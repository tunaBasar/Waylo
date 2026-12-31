package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.service.PublicPricingService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.concurrent.TimeUnit;

/** Public (gateway access rule): general commission rate per business type and the payout day promise for /isletme. */
@RestController
@RequestMapping("/api/public/commission-rates")
public class PublicPricingController {

    private final PublicPricingService pricing;

    public PublicPricingController(PublicPricingService pricing) {
        this.pricing = pricing;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<PublicPricingService.PublicPricing>> get() {
        return ResponseEntity.ok().cacheControl(CacheControl.maxAge(30, TimeUnit.SECONDS).cachePublic())
                .body(ApiResponse.of(pricing.current()));
    }
}
