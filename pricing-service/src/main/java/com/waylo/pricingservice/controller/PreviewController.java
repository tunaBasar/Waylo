package com.waylo.pricingservice.controller;

import com.waylo.pricingservice.dto.PreviewRequest;
import com.waylo.pricingservice.dto.PreviewResponse;
import com.waylo.pricingservice.service.PreviewService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Customer-facing preview endpoint (§5).
 */
@RestController
@RequestMapping("/api/pricing")
public class PreviewController {

    private final PreviewService previewService;
    private final com.waylo.pricingservice.service.QuoteService quoteService;

    public PreviewController(PreviewService previewService, com.waylo.pricingservice.service.QuoteService quoteService) {
        this.previewService = previewService;
        this.quoteService = quoteService;
    }

    /** i1: body of POST /api/pricing/promo-check: the code, the verticals of the cart and its total. */
    public record CodeCheckRequest(String promoCode, java.util.List<String> verticals, java.math.BigDecimal grossAmount) { }

    /**
     * Checks a promo code when the customer enters it (nothing reserved): 200 with the vertical it applies to, or 422
     * PROMO_CODE_INVALID, PROMO_CODE_EXPIRED, PROMO_CODE_MAX_USES_REACHED, MIN_ORDER_NOT_MET like the order.
     */
    @PostMapping("/promo-check")
    public ResponseEntity<com.waylo.pricingservice.service.QuoteService.CodeCheck> promoCheck(
            @RequestHeader(value = "X-User-Id", required = false) String userId, @RequestBody CodeCheckRequest request) {
        return ResponseEntity.ok(quoteService.checkCode(request.promoCode(), request.verticals(), request.grossAmount(), userId));
    }

    /**
     * Compute a pricing preview (no reservation).
     * POST /api/pricing/preview
     */
    @PostMapping("/preview")
    public ResponseEntity<PreviewResponse> preview(@RequestBody PreviewRequest request) {
        return ResponseEntity.ok(previewService.preview(request, request.promoCode()));
    }
}
