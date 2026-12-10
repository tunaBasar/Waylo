package com.waylo.paymentservice.provider;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Fake provider for dev and CI. Moves no real money. Never created under the {@code prod} profile
 * (see {@link PaymentProviderConfig}). Every response built from it is labelled provider=TEST so the UI can show "TEST ODEME".
 * Tokens: TEST_OK approves, TEST_DECLINE declines, anything else is rejected as a bad request.
 */
public class TestPaymentProvider implements PaymentProvider {

    public static final String NAME = "TEST";
    public static final String TOKEN_OK = "TEST_OK";
    public static final String TOKEN_DECLINE = "TEST_DECLINE";

    private static final Logger log = LoggerFactory.getLogger(TestPaymentProvider.class);

    /** IYZICO-CONTRACT.md 3.7: TEST hosted mode answers HOSTED_PAGE and serves /api/payments/test-checkout/{sessionId}. */
    private final boolean hosted;
    private final Map<String, CheckoutRequest> checkouts = new java.util.concurrent.ConcurrentHashMap<>();
    private final Map<String, Boolean> outcomes = new java.util.concurrent.ConcurrentHashMap<>();

    public TestPaymentProvider() { this(false); }

    public TestPaymentProvider(boolean hosted) { this.hosted = hosted; }

    @Override
    public boolean hostedCheckout() { return hosted; }

    @Override
    public CheckoutStart startCheckout(CheckoutRequest request) {
        if (!hosted) throw new UnsupportedOperationException("TEST hosted mode is off");
        String token = "TESTCF-" + request.sessionId();
        checkouts.put(token, request);
        log.info("[TEST PROVIDER] hosted checkout {} for intent {}", request.sessionId(), request.intentId());
        return new CheckoutStart(token, "/api/payments/test-checkout/" + request.sessionId());
    }

    /** The TEST page's button: success ("Başarılı ödeme") or decline ("Reddedilen ödeme"). */
    public void recordTestOutcome(String token, boolean success) {
        if (checkouts.containsKey(token)) outcomes.putIfAbsent(token, success);
    }

    /** Answers from the button; before a button was pressed (or after a restart) the payment is not finished. */
    @Override
    public CheckoutResult retrieveCheckout(String token, String conversationId) {
        CheckoutRequest r = checkouts.get(token);
        Boolean ok = outcomes.get(token);
        if (r == null || ok == null) {
            return new CheckoutResult("INIT_THREEDS", null, null, null, null, null, null, null, null, null, null, List.of(), true);
        }
        String base = r.sessionId().toString();
        if (!ok) {
            return new CheckoutResult("FAILURE", null, null, base, r.intentId().toString(), r.currency(), r.amount(), r.amount(),
                    null, "TEST_DECLINE", "Kart reddedildi.", List.of(), true);
        }
        List<ItemTransaction> items = r.items().stream().map(i -> new ItemTransaction(i.orderItemId().toString(),
                "TEST-ITEM-" + base + "-" + i.orderItemId(), i.price(), i.subMerchantKey(), i.subMerchantPrice())).toList();
        return new CheckoutResult("SUCCESS", 1, "TEST-PAY-" + base, base, r.intentId().toString(), r.currency(), r.amount(),
                r.amount(), java.math.BigDecimal.ZERO, null, null, items, true);
    }

    @Override
    public String name() { return NAME; }

    @Override
    public boolean requiresPayoutAccount() { return false; }

    @Override
    public AuthorizeResult authorize(AuthorizeRequest request) {
        String token = request.paymentToken();
        if (TOKEN_DECLINE.equals(token)) {
            return AuthorizeResult.declined("CARD_DECLINED");
        }
        if (!TOKEN_OK.equals(token)) {
            throw new IllegalArgumentException("Unknown TEST card token, use " + TOKEN_OK + " or " + TOKEN_DECLINE);
        }
        Map<UUID, String> refs = new HashMap<>();
        request.items().forEach(i -> refs.put(i.orderItemId(), "TEST-ITEM-" + UUID.randomUUID()));
        String paymentId = "TEST-PAY-" + UUID.randomUUID();
        log.info("[TEST PROVIDER] authorized {} {} for order {} as {}", request.amount(), request.currency(), request.orderId(), paymentId);
        return AuthorizeResult.ok(paymentId, refs);
    }

    @Override
    public void releaseItem(ReleaseRequest request) {
        log.info("[TEST PROVIDER] released item {} to sub merchant {}", request.providerItemRef(), request.subMerchantKey());
    }

    @Override
    public void refundItem(RefundRequest request) {
        log.info("[TEST PROVIDER] refunded item {}", request.providerItemRef());
    }

    @Override
    public void cancel(String providerPaymentId) {
        log.info("[TEST PROVIDER] cancelled payment {}", providerPaymentId);
    }

    @Override
    public String upsertSubMerchant(SubMerchant request, String existingKey) {
        return existingKey != null ? existingKey : "TEST-SUBMERCHANT-" + request.organizationId();
    }
}
