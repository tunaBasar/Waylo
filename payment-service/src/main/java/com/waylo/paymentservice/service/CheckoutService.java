package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.CrmClient;
import com.waylo.paymentservice.domain.CheckoutSession;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import com.waylo.paymentservice.domain.PaymentReconciliation;
import com.waylo.paymentservice.domain.ReconciliationStatus;
import com.waylo.paymentservice.dto.CheckoutDtos;
import com.waylo.paymentservice.exception.BadRequestException;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.exception.ConflictException;
import com.waylo.paymentservice.exception.ResourceNotFoundException;
import com.waylo.paymentservice.provider.CheckoutMode;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.repository.CheckoutSessionRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import com.waylo.paymentservice.repository.PaymentReconciliationRepository;
import com.waylo.observability.BusinessMetrics;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Hosted payment page flow (IYZICO-CONTRACT.md 3.1-3.5, 3.7): checkout start, and the one completion method shared by the
 * customer's callback and the reconciliation job (3.3, 3.4). Completion runs under the intent row lock and is idempotent per
 * session. Card data never reaches Waylo; buyer data and identity numbers are never logged.
 */
@Service
public class CheckoutService {

    private static final Logger log = LoggerFactory.getLogger(CheckoutService.class);
    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    static final Duration SESSION_TTL = Duration.ofMinutes(30);
    static final ZoneId TURKEY = ZoneId.of("Europe/Istanbul");
    /** iyzico's identityNumber when the merchant does not collect the buyer's TCKN (crm has none). */
    static final String NO_IDENTITY = "11111111111";

    public static final String RESULT_SUCCESS = "success";
    public static final String RESULT_PROCESSING = "processing";
    public static final String RESULT_FAILED = "failed";

    private final PaymentIntentService intentService;
    private final PaymentIntentRepository intents;
    private final CheckoutSessionRepository sessions;
    private final PaymentReconciliationRepository reconciliations;
    private final CrmClient crm;
    private final PaymentProvider provider;
    private final Clock clock;
    private final BigDecimal feeReserveRate;
    private final String callbackBaseUrl;
    private final String webReturnUrl;
    private final boolean allowExpoReturn;

    public CheckoutService(PaymentIntentService intentService, PaymentIntentRepository intents, CheckoutSessionRepository sessions,
                           PaymentReconciliationRepository reconciliations, CrmClient crm, PaymentProvider provider, Clock clock,
                           @Value("${waylo.payments.iyzico.fee-reserve-rate:0.05}") BigDecimal feeReserveRate,
                           @Value("${waylo.payments.iyzico.callback-base-url:}") String callbackBaseUrl,
                           @Value("${waylo.payments.iyzico.web-return-url:http://localhost:3000/odeme/sonuc}") String webReturnUrl,
                           @Value("${waylo.payments.iyzico.allow-expo-return:true}") boolean allowExpoReturn) {
        this.intentService = intentService;
        this.intents = intents;
        this.sessions = sessions;
        this.reconciliations = reconciliations;
        this.crm = crm;
        this.provider = provider;
        this.clock = clock;
        this.feeReserveRate = feeReserveRate;
        this.callbackBaseUrl = callbackBaseUrl;
        this.webReturnUrl = webReturnUrl;
        this.allowExpoReturn = allowExpoReturn;
    }

    /** Request context of a checkout start (headers the gateway forwards). */
    public record Origin(String forwardedProto, String forwardedHost, String requestBase, String clientIp) {}

    /** What the callback answers: 303 to returnUrl with the result hint. */
    public record Outcome(UUID intentId, UUID orderId, String result, String returnUrl) {
        public String redirect() { return ReturnUrls.withResult(returnUrl, intentId, orderId, result); }
    }

    @Transactional(readOnly = true)
    public com.waylo.paymentservice.dto.IntentResponse intentForOwner(UUID userId, UUID intentId) {
        if (userId == null) throw new com.waylo.paymentservice.exception.AuthenticationRequiredException("Authentication required");
        PaymentIntent p = intents.findById(intentId).orElseThrow(() -> new ResourceNotFoundException("PaymentIntent", "id", intentId));
        if (!p.getCustomerId().equals(userId)) {
            throw new com.waylo.paymentservice.exception.AccessDeniedException("Payment does not belong to the authenticated customer");
        }
        return com.waylo.paymentservice.dto.IntentResponse.from(p);
    }

    public CheckoutDtos.CheckoutModeResponse mode() {
        String mode = provider.hostedCheckout() ? CheckoutMode.HOSTED_PAGE : CheckoutMode.TEST_BUTTONS;
        return new CheckoutDtos.CheckoutModeResponse(mode, provider.name(), "TEST".equals(provider.name()));
    }

    // ------------------------------------------------------------------------------------------------------- start

    /**
     * POST /api/payments/intents/{id}/checkout. Same checks as confirm; TEST_BUTTONS -> 409 CHECKOUT_NOT_SUPPORTED; missing
     * billing data -> 422 BILLING_INFO_REQUIRED {missing}; amount >= 100.000 TL -> 422 AMOUNT_ABOVE_PROVIDER_LIMIT. Every call
     * starts a new session and supersedes the open one.
     */
    @Transactional
    public CheckoutDtos.CheckoutResponse start(UUID userId, String role, UUID intentId, CheckoutDtos.CheckoutRequest body,
                                               Origin origin) {
        if (!provider.hostedCheckout()) {
            throw new ConflictException("CHECKOUT_NOT_SUPPORTED", "This payment uses the TEST buttons, not the hosted page");
        }
        String client = body == null || body.client() == null ? "WEB" : body.client().trim().toUpperCase(java.util.Locale.ROOT);
        if (!client.equals("WEB") && !client.equals("MOBILE")) throw new BadRequestException("VALIDATION_ERROR", "client must be WEB or MOBILE");
        String returnUrl = ReturnUrls.resolve(client, body == null ? null : body.returnUrl(), webReturnUrl, allowExpoReturn);

        PaymentIntentService.HostedPlan plan = intentService.prepareHosted(userId, role, intentId);
        PaymentIntent intent = plan.intent();
        HostedBasket.requireBelowLimit(intent.getAmount());
        PaymentProvider.Buyer buyer = buyer(userId, origin.clientIp());
        HostedBasket.Basket basket = HostedBasket.build(plan.lines(), intent.getAmount(), feeReserveRate);
        if (basket.items().isEmpty()) {
            throw new BusinessRuleException("NOTHING_TO_PAY", "This payment has no amount to charge");
        }

        Instant now = clock.instant();
        for (CheckoutSession open : sessions.findByIntentIdAndStatus(intent.getId(), CheckoutSession.Status.OPEN)) {
            open.setStatus(CheckoutSession.Status.SUPERSEDED);
            open.setCompletedAt(now);
            sessions.save(open);
        }
        CheckoutSession s = new CheckoutSession();
        s.setId(UUID.randomUUID());
        s.setIntentId(intent.getId());
        s.setProvider(provider.name());
        s.setClient(CheckoutSession.Client.valueOf(client));
        s.setReturnUrl(returnUrl);
        s.setStatus(CheckoutSession.Status.OPEN);
        s.setBasketJson(MAPPER.writeValueAsString(new StoredBasket(basket.items(), basket.zeroRefs())));
        s.setCreatedAt(now);
        s.setExpiresAt(now.plus(SESSION_TTL));

        String callback = ReturnUrls.callbackUrl(callbackBaseUrl, origin.forwardedProto(), origin.forwardedHost(), origin.requestBase());
        PaymentProvider.CheckoutStart started = provider.startCheckout(new PaymentProvider.CheckoutRequest(s.getId(), intent.getId(),
                intent.getAmount(), intent.getCurrency(), callback, buyer, basket.items()));
        s.setProviderToken(started.token());
        sessions.saveAndFlush(s);
        if (intent.getStatus() == PaymentIntentStatus.FAILED) {
            intent.setStatus(PaymentIntentStatus.REQUIRES_PAYMENT);
            intent.setFailureCode(null);
            intent.setFailureMessage(null);
        }
        intents.saveAndFlush(intent);
        String page = started.paymentPageUrl();
        if (page.startsWith("/")) {
            page = callback.substring(0, callback.length() - "/api/payments/hosted/callback".length()) + page;
        }
        log.info("Hosted checkout session {} started for intent {} ({} basket items)", s.getId(), intent.getId(), basket.items().size());
        return new CheckoutDtos.CheckoutResponse(intent.getId(), intent.getOrderId(), s.getId(), page, s.getExpiresAt());
    }

    /** crm buyer data; 422 BILLING_INFO_REQUIRED {missing: phone, address, city}. */
    private PaymentProvider.Buyer buyer(UUID userId, String ip) {
        CrmClient.Envelope<CrmClient.Buyer> env = crm.buyer(userId);
        CrmClient.Buyer b = env == null ? null : env.data();
        if (b == null) throw new ResourceNotFoundException("Customer", "id", userId);
        String gsm = PayoutProfileRules.normalizeGsm(b.phone());
        List<String> missing = new ArrayList<>();
        if (gsm == null) missing.add("phone");
        if (b.billingAddress() == null || b.billingAddress().isBlank()) missing.add("address");
        if (b.billingCity() == null || b.billingCity().isBlank()) missing.add("city");
        if (!missing.isEmpty()) {
            throw new BusinessRuleException("BILLING_INFO_REQUIRED", "Ödeme için fatura bilgileriniz gerekiyor.",
                    Map.of("missing", missing));
        }
        return new PaymentProvider.Buyer(userId, b.firstName(), b.lastName(), NO_IDENTITY, b.email(), gsm, b.billingAddress(),
                b.billingCity(), ip == null || ip.isBlank() ? "127.0.0.1" : ip);
    }

    // -------------------------------------------------------------------------------------------------- completion

    /** The callback (public, form field token). Unknown token -> 404. */
    @Transactional
    public Outcome completeByToken(String token) {
        if (token == null || token.isBlank()) throw new BadRequestException("VALIDATION_ERROR", "token is required");
        UUID sessionId = sessions.findIdByProviderToken(token.trim())
                .orElseThrow(() -> new ResourceNotFoundException("CheckoutSession", "token", "?"));
        return complete(sessionId);
    }

    /**
     * IYZICO-CONTRACT.md 3.3, shared by callback and reconciliation: intent row lock first, then the session; a session
     * that is no longer OPEN answers from its stored state (second callback, callback and reconciliation at once).
     */
    @Transactional
    public Outcome complete(UUID sessionId) {
        UUID intentId = sessions.findIntentIdById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("CheckoutSession", "id", sessionId));
        PaymentIntent intent = intents.findByIdForUpdate(intentId)
                .orElseThrow(() -> new ResourceNotFoundException("PaymentIntent", "id", intentId));
        CheckoutSession s = sessions.findByIdForUpdate(sessionId).orElseThrow();
        if (s.getStatus() != CheckoutSession.Status.OPEN) return outcome(intent, s, stored(s, intent));

        PaymentProvider.CheckoutResult r = provider.retrieveCheckout(s.getProviderToken(), s.getId().toString());
        Instant now = clock.instant();

        if (!r.success() && !r.failure()) {
            if (now.isAfter(s.getExpiresAt()) && intent.getStatus() != PaymentIntentStatus.PROCESSING) {
                s.setStatus(CheckoutSession.Status.EXPIRED);
                s.setCompletedAt(now);
                sessions.saveAndFlush(s);
                return outcome(intent, s, RESULT_FAILED);
            }
            return outcome(intent, s, RESULT_PROCESSING);
        }
        if (r.failure() || (r.fraudStatus() != null && r.fraudStatus() == -1)) {
            String code = r.failure() ? (r.errorCode() == null ? "PAYMENT_FAILED" : r.errorCode()) : "FRAUD_REJECTED";
            if (r.success() && r.paymentId() != null) voidPayment(s, r);
            fail(intent, s, code, r.errorMessage(), now);
            BusinessMetrics.increment("waylo.payments", "outcome", "failed");
            return outcome(intent, s, RESULT_FAILED);
        }
        StoredBasket basket = MAPPER.readValue(s.getBasketJson(), StoredBasket.class);
        List<String> problems = mismatches(r, s, intent, basket);
        if (!problems.isEmpty()) {
            log.error("Hosted payment of intent {} session {} does not match what was sent: {}; payment voided, manual review",
                    intent.getId(), s.getId(), problems);
            PaymentIntentStatus before = intent.getStatus();
            if (r.paymentId() != null) voidPayment(s, r);
            fail(intent, s, "PROVIDER_MISMATCH", null, now);
            intent.setProviderPaymentId(r.paymentId());
            intents.saveAndFlush(intent);
            reconciliations.save(new PaymentReconciliation(intent, before, null, ReconciliationStatus.MANUAL_REVIEW,
                    "hosted payment mismatch: " + String.join("; ", problems), now));
            return outcome(intent, s, RESULT_FAILED);
        }
        if (r.fraudStatus() != null && r.fraudStatus() == 0) {
            intent.setStatus(PaymentIntentStatus.PROCESSING);
            intent.setProviderPaymentId(r.paymentId());
            intents.saveAndFlush(intent);
            return outcome(intent, s, RESULT_PROCESSING);
        }

        Map<UUID, String> refs = new HashMap<>(basket.zeroRefs() == null ? Map.of() : basket.zeroRefs());
        for (PaymentProvider.ItemTransaction t : r.items()) refs.put(UUID.fromString(t.itemId()), t.paymentTransactionId());
        intent.setProviderFeeAmount(r.fee());
        // IYZICO-CONTRACT.md 4.1: provider_settled_amount = subMerchantPrice for iyzico, 0 for TEST
        Map<UUID, BigDecimal> settled = new HashMap<>();
        if (!"TEST".equals(provider.name())) {
            for (PaymentProvider.BasketItem i : basket.items()) settled.put(i.orderItemId(), i.subMerchantPrice());
        }
        try {
            intentService.captureHosted(intent, r.paymentId(), refs, settled);
        } catch (ConflictException | BusinessRuleException refused) {
            // the order refused the paid call (hold expired while paying): give the money back
            String code = refused instanceof ConflictException c ? c.getCode() : ((BusinessRuleException) refused).getRuleCode();
            log.warn("Order {} refused the paid call ({}) after hosted payment {}: voiding", intent.getOrderId(), code, s.getId());
            voidPayment(s, r);
            intent.setProviderPaymentId(r.paymentId());
            fail(intent, s, PaymentIntentService.ORDER_CANCELLED_NOT_CHARGED.equals(code) ? code : "ORDER_EXPIRED_REFUNDED", null, now);
            return outcome(intent, s, RESULT_FAILED);
        }
        s.setStatus(CheckoutSession.Status.COMPLETED);
        s.setCompletedAt(now);
        sessions.saveAndFlush(s);
        return outcome(intent, s, RESULT_SUCCESS);
    }

    /** 3.3 checks. Empty = the provider's answer is exactly what was sent. */
    static List<String> mismatches(PaymentProvider.CheckoutResult r, CheckoutSession s, PaymentIntent intent, StoredBasket basket) {
        List<String> p = new ArrayList<>();
        if (!r.signatureValid()) p.add("bad signature");
        // iyzico echoes the request's conversationId; a missing one is no mismatch, a different one is
        if (r.conversationId() != null && !r.conversationId().isBlank() && !s.getId().toString().equals(r.conversationId())) {
            p.add("conversationId");
        }
        if (!intent.getId().toString().equals(r.basketId())) p.add("basketId");
        if (!intent.getCurrency().equals(r.currency())) p.add("currency");
        if (r.price() == null || r.price().compareTo(intent.getAmount()) != 0) p.add("price");
        if (r.paidPrice() == null || r.paidPrice().compareTo(intent.getAmount()) != 0) p.add("paidPrice");
        Map<String, PaymentProvider.BasketItem> sent = new LinkedHashMap<>();
        for (PaymentProvider.BasketItem i : basket.items()) sent.put(i.orderItemId().toString(), i);
        if (r.items().size() != sent.size()) p.add("item count");
        for (PaymentProvider.ItemTransaction t : r.items()) {
            PaymentProvider.BasketItem i = sent.get(t.itemId());
            if (i == null) { p.add("unknown item"); continue; }
            if (t.paymentTransactionId() == null || t.paymentTransactionId().isBlank()) p.add("item ref " + t.itemId());
            if (t.price() == null || t.price().compareTo(i.price()) != 0) p.add("item price " + t.itemId());
            if (t.subMerchantKey() == null || !t.subMerchantKey().equals(i.subMerchantKey())) p.add("item subMerchantKey " + t.itemId());
            if (t.subMerchantPrice() == null || t.subMerchantPrice().compareTo(i.subMerchantPrice()) != 0) {
                p.add("item subMerchantPrice " + t.itemId());
            }
        }
        return p;
    }

    /**
     * Gives a captured hosted payment back: the provider's cancel on the day it was taken (Turkey time), otherwise a
     * refund of every item ref (3.3, 4.4). Failures are logged for manual review and do not stop the completion.
     */
    void voidPayment(CheckoutSession s, PaymentProvider.CheckoutResult r) {
        try {
            if (LocalDate.ofInstant(clock.instant(), TURKEY).equals(LocalDate.ofInstant(s.getCreatedAt(), TURKEY))) {
                provider.cancel(r.paymentId());
            } else {
                for (PaymentProvider.ItemTransaction t : r.items()) {
                    provider.refundItem(new PaymentProvider.RefundRequest(r.paymentId(), t.paymentTransactionId(), t.price(),
                            r.currency() == null ? "TRY" : r.currency()));
                }
            }
        } catch (RuntimeException e) {
            log.error("Could not void hosted payment of session {} ({}), reconcile manually", s.getId(), e.getClass().getSimpleName());
        }
    }

    private void fail(PaymentIntent intent, CheckoutSession s, String code, String message, Instant now) {
        intent.setStatus(PaymentIntentStatus.FAILED);
        intent.setFailureCode(code);
        intent.setFailureMessage(message);
        intents.saveAndFlush(intent);
        s.setStatus(CheckoutSession.Status.FAILED);
        s.setFailureCode(code);
        s.setCompletedAt(now);
        sessions.saveAndFlush(s);
    }

    private static String stored(CheckoutSession s, PaymentIntent intent) {
        if (s.getStatus() == CheckoutSession.Status.COMPLETED) return RESULT_SUCCESS;
        if (s.getStatus() == CheckoutSession.Status.OPEN && intent.getStatus() == PaymentIntentStatus.PROCESSING) return RESULT_PROCESSING;
        return RESULT_FAILED;
    }

    private static Outcome outcome(PaymentIntent intent, CheckoutSession s, String result) {
        return new Outcome(intent.getId(), intent.getOrderId(), result, s.getReturnUrl());
    }

    /** The basket as sent, kept on the session for the 3.3 comparison and the ZERO-ITEM refs. */
    public record StoredBasket(List<PaymentProvider.BasketItem> items, Map<UUID, String> zeroRefs) {}

    /** 3.4: OPEN sessions older than minAge (the reconciliation job completes each in its own transaction). */
    @Transactional(readOnly = true)
    public List<UUID> openSessionsBefore(Instant cutoff, int limit) {
        return sessions.findOpenBefore(cutoff, org.springframework.data.domain.PageRequest.of(0, limit));
    }
}
