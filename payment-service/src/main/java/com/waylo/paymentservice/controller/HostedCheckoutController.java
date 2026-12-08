package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.dto.CheckoutDtos;
import com.waylo.paymentservice.exception.ResourceNotFoundException;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.provider.TestPaymentProvider;
import com.waylo.paymentservice.repository.CheckoutSessionRepository;
import com.waylo.paymentservice.service.CheckoutService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.UUID;

/**
 * Hosted payment page (IYZICO-CONTRACT.md 3.1, 3.7). checkout-mode and checkout need the customer (gateway JWT);
 * the callback and the TEST page are public (gateway public routes): the callback trusts nothing but the token and reads
 * the result from the provider.
 */
@RestController
@RequestMapping("/api/payments")
public class HostedCheckoutController {

    private final CheckoutService checkout;
    private final PaymentProvider provider;
    private final CheckoutSessionRepository sessions;

    public HostedCheckoutController(CheckoutService checkout, PaymentProvider provider, CheckoutSessionRepository sessions) {
        this.checkout = checkout;
        this.provider = provider;
        this.sessions = sessions;
    }

    /** Side-effect free: lets the screens choose the buttons before an intent exists. */
    @GetMapping("/checkout-mode")
    public ResponseEntity<ApiResponse<CheckoutDtos.CheckoutModeResponse>> mode(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId) {
        if (userId == null) throw new com.waylo.paymentservice.exception.AuthenticationRequiredException("Authentication required");
        return ResponseEntity.ok(ApiResponse.of(checkout.mode()));
    }

    /** Owner-only read of one intent (split share result page polls its own share intent). */
    @GetMapping("/intents/{id}")
    public ResponseEntity<ApiResponse<com.waylo.paymentservice.dto.IntentResponse>> intent(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(checkout.intentForOwner(userId, id)));
    }

    @PostMapping("/intents/{id}/checkout")
    public ResponseEntity<ApiResponse<CheckoutDtos.CheckoutResponse>> start(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestHeader(value = "X-Forwarded-Proto", required = false) String forwardedProto,
            @RequestHeader(value = "X-Forwarded-Host", required = false) String forwardedHost,
            @RequestHeader(value = "X-Forwarded-For", required = false) String forwardedFor,
            @PathVariable UUID id, @RequestBody(required = false) CheckoutDtos.CheckoutRequest body, HttpServletRequest request) {
        String requestBase = request.getScheme() + "://" + request.getServerName() + ":" + request.getServerPort();
        String ip = forwardedFor != null && !forwardedFor.isBlank() ? forwardedFor.split(",")[0].trim() : request.getRemoteAddr();
        return ResponseEntity.ok(ApiResponse.of(checkout.start(userId, role, id, body,
                new CheckoutService.Origin(forwardedProto, forwardedHost, requestBase, ip))));
    }

    /**
     * The provider sends the customer's browser here with a form POST carrying token (TEST page: plus testResult).
     * Completes (3.3) and answers 303 to the session's return URL with ?intent=..&order=..&result=success|processing|failed.
     */
    @PostMapping(value = "/hosted/callback", consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    public ResponseEntity<Void> callback(@RequestParam(value = "token", required = false) String token,
                                         @RequestParam(value = "testResult", required = false) String testResult) {
        if (testResult != null && token != null && provider instanceof TestPaymentProvider test && test.hostedCheckout()) {
            test.recordTestOutcome(token.trim(), "success".equals(testResult));
        }
        CheckoutService.Outcome outcome = checkout.completeByToken(token);
        return ResponseEntity.status(HttpStatus.SEE_OTHER).location(URI.create(outcome.redirect()))
                .cacheControl(CacheControl.noStore()).build();
    }

    /** 3.7: the TEST hosted mode's payment page. 404 in every other mode. */
    @GetMapping(value = "/test-checkout/{sessionId}", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> testPage(@PathVariable UUID sessionId) {
        if (!(provider instanceof TestPaymentProvider) || !provider.hostedCheckout()) {
            throw new ResourceNotFoundException("TestCheckout", "sessionId", sessionId);
        }
        var s = sessions.findById(sessionId).orElseThrow(() -> new ResourceNotFoundException("CheckoutSession", "id", sessionId));
        String token = s.getProviderToken();
        String html = """
                <!doctype html>
                <html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
                <title>TEST ÖDEME SAYFASI</title>
                <style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:3rem auto;padding:0 1rem}
                h1{font-size:1.4rem}.b{display:block;width:100%%;padding:.9rem;margin:.6rem 0;font-size:1rem;border:0;border-radius:.5rem;cursor:pointer}
                .ok{background:#16794c;color:#fff}.no{background:#b3261e;color:#fff}p{color:#444}</style></head>
                <body><h1>TEST ÖDEME SAYFASI</h1>
                <p>Bu sayfa gerçek bir ödeme almaz. Sonucu aşağıdaki düğmelerle seçin.</p>
                <form method="post" action="/api/payments/hosted/callback">
                <input type="hidden" name="token" value="%s">
                <button class="b ok" type="submit" name="testResult" value="success">Başarılı ödeme</button>
                <button class="b no" type="submit" name="testResult" value="decline">Reddedilen ödeme</button>
                </form></body></html>
                """.formatted(token == null ? "" : token.replaceAll("[^A-Za-z0-9\\-]", ""));
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_TYPE, "text/html;charset=UTF-8")
                .cacheControl(CacheControl.noStore()).body(html);
    }
}
