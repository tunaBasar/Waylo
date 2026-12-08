package com.waylo.crmservice.controller;

import com.waylo.crmservice.dto.ApiResponse;
import com.waylo.crmservice.service.LoyaltyLedger;
import com.waylo.crmservice.service.LoyaltyService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * Loyalty points (LOYALTY-CONTRACT.md). Customer: own balance, history and checkout quote (X-User-Id from the gateway).
 * Admin: any customer's balance and a manual +/- adjustment with a required reason (CrmAccessFilter: ADMIN only).
 * Internal (signed service token): hold / commit / release / return / reversal and per-order entries.
 */
@RestController
public class LoyaltyController {

    /** howItWorks: the texts of "Nasıl çalışır?" so web and mobile show the same rule. */
    public record MyLoyalty(boolean earningEnabled, int points, int heldPoints, BigDecimal valueTl, List<LoyaltyLedger.Entry> history,
                            List<String> howItWorks) { }

    public record AdjustRequest(Integer points, String reason, String requestKey) { }

    public record HoldRequest(UUID customerId, UUID orderId, Integer points, BigDecimal orderTotal, String currency) { }

    public record ReturnRequest(UUID orderItemId, Integer itemPoints, BigDecimal refundAmount, BigDecimal paidAmount, String key) { }

    static final List<String> HOW_IT_WORKS = List.of(
            "Ödediğiniz her 1 TL için 1 puan kazanırsınız.",
            "Puanlar hizmeti kullandıktan sonra hesabınıza yüklenir.",
            "100 puan = 1 TL indirim; puanlar 100'ün katları olarak kullanılır.",
            "Puanla siparişin en fazla yarısı ödenebilir.",
            "İptal edilen siparişte kullandığınız puanlar iade tutarıyla orantılı olarak geri yüklenir.");

    private final LoyaltyLedger ledger;
    private final LoyaltyService loyalty;

    public LoyaltyController(LoyaltyLedger ledger, LoyaltyService loyalty) {
        this.ledger = ledger;
        this.loyalty = loyalty;
    }

    // ---- customer ----------------------------------------------------------------------------------------------

    @GetMapping("/api/customers/me/loyalty")
    public ResponseEntity<ApiResponse<MyLoyalty>> mine(@RequestHeader("X-User-Id") UUID userId,
                                                      @RequestParam(defaultValue = "0") int page,
                                                      @RequestParam(defaultValue = "20") int size) {
        LoyaltyLedger.Balance b = ledger.balance(userId);
        return ResponseEntity.ok(ApiResponse.of(new MyLoyalty(loyalty.isEnabled(), b.points(), b.heldPoints(), b.valueTl(),
                ledger.history(userId, page, size), HOW_IT_WORKS)));
    }

    /** Checkout: what the caller may use on an order of this total (after other discounts). */
    @GetMapping("/api/customers/me/loyalty/quote")
    public ResponseEntity<ApiResponse<LoyaltyLedger.Quote>> myQuote(@RequestHeader("X-User-Id") UUID userId,
                                                                   @RequestParam BigDecimal total,
                                                                   @RequestParam(defaultValue = "TRY") String currency) {
        return ResponseEntity.ok(ApiResponse.of(ledger.quote(userId, total, currency)));
    }

    // ---- admin -------------------------------------------------------------------------------------------------

    /** Order detail lines for the caller's own order only (entries of other customers are filtered out). */
    @GetMapping("/api/customers/me/loyalty/orders/{orderId}")
    public ResponseEntity<ApiResponse<List<LoyaltyLedger.Entry>>> myOrder(@RequestHeader("X-User-Id") UUID userId,
                                                                         @PathVariable UUID orderId) {
        return ResponseEntity.ok(ApiResponse.of(ledger.forOrder(orderId, userId)));
    }

    @GetMapping("/api/customers/{id}/loyalty")
    public ResponseEntity<ApiResponse<MyLoyalty>> ofCustomer(@PathVariable UUID id,
                                                            @RequestParam(defaultValue = "0") int page,
                                                            @RequestParam(defaultValue = "20") int size) {
        LoyaltyLedger.Balance b = ledger.balance(id);
        return ResponseEntity.ok(ApiResponse.of(new MyLoyalty(loyalty.isEnabled(), b.points(), b.heldPoints(), b.valueTl(),
                ledger.history(id, page, size), HOW_IT_WORKS)));
    }

    @PostMapping("/api/customers/{id}/loyalty/adjustments")
    public ResponseEntity<ApiResponse<LoyaltyLedger.Entry>> adjust(@PathVariable UUID id,
                                                                  @RequestHeader(value = "X-User-Id", required = false) String adminId,
                                                                  @RequestBody AdjustRequest req) {
        int pts = req == null || req.points() == null ? 0 : req.points();
        return ResponseEntity.ok(ApiResponse.of(ledger.adjust(id, pts, req == null ? null : req.reason(), adminId,
                req == null ? null : req.requestKey()), "Loyalty points adjusted"));
    }

    // ---- internal (package-booking-service, payment-service) ----------------------------------------------------

    @GetMapping("/internal/loyalty/quote")
    public ResponseEntity<ApiResponse<LoyaltyLedger.Quote>> quote(@RequestParam UUID customerId, @RequestParam BigDecimal total,
                                                                 @RequestParam(defaultValue = "TRY") String currency) {
        return ResponseEntity.ok(ApiResponse.of(ledger.quote(customerId, total, currency)));
    }

    @PostMapping("/internal/loyalty/holds")
    public ResponseEntity<ApiResponse<LoyaltyLedger.Entry>> hold(@RequestBody HoldRequest r) {
        return ResponseEntity.ok(ApiResponse.of(ledger.hold(r.customerId(), r.orderId(), r.points() == null ? 0 : r.points(),
                r.orderTotal(), r.currency())));
    }

    @PostMapping("/internal/loyalty/orders/{orderId}/commit")
    public ResponseEntity<ApiResponse<LoyaltyLedger.Entry>> commit(@PathVariable UUID orderId) {
        return ResponseEntity.ok(ApiResponse.of(ledger.commit(orderId).orElse(null)));
    }

    @PostMapping("/internal/loyalty/orders/{orderId}/release")
    public ResponseEntity<ApiResponse<LoyaltyLedger.Entry>> release(@PathVariable UUID orderId) {
        return ResponseEntity.ok(ApiResponse.of(ledger.release(orderId).orElse(null)));
    }

    @PostMapping("/internal/loyalty/orders/{orderId}/returns")
    public ResponseEntity<ApiResponse<LoyaltyLedger.Entry>> giveBack(@PathVariable UUID orderId, @RequestBody ReturnRequest r) {
        return ResponseEntity.ok(ApiResponse.of(ledger.returnPoints(orderId, r.orderItemId(), r.itemPoints() == null ? 0 : r.itemPoints(),
                r.refundAmount(), r.paidAmount(), r.key()).orElse(null)));
    }

    @PostMapping("/internal/loyalty/items/{orderItemId}/reversal")
    public ResponseEntity<ApiResponse<LoyaltyLedger.Entry>> reverse(@PathVariable UUID orderItemId) {
        return ResponseEntity.ok(ApiResponse.of(ledger.reverse(orderItemId).orElse(null)));
    }

    /** Order detail: "Bu siparişte 1.250 puan kullanıldı" / "Bu siparişten 980 puan kazandınız". */
    @GetMapping("/internal/loyalty/orders/{orderId}")
    public ResponseEntity<ApiResponse<List<LoyaltyLedger.Entry>>> forOrder(@PathVariable UUID orderId) {
        return ResponseEntity.ok(ApiResponse.of(ledger.forOrder(orderId)));
    }
}
