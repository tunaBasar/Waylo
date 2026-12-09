package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.util.UUID;

/** Internal pricing-service API (PRICING-CONTRACT.md section 3). Signed X-Service-Token is added globally (service-auth-common). */
@FeignClient(name = "pricing-service", contextId = "pricingClient", path = "/internal/pricing",
        configuration = PricingFeignConfig.class)
public interface PricingClient {

    /** Quote body, bare or wrapped in an ApiResponse envelope (both are accepted by PricingApplier). */
    @PostMapping("/quote")
    JsonNode quote(@RequestBody QuoteRequest request);

    /** IYZICO-CONTRACT.md 9.1: dated tax lines of a sale that got none at order time. */
    @PostMapping("/tax-lines")
    JsonNode taxLines(@RequestBody TaxLinesRequest request);

    record TaxLinesRequest(String vertical, UUID supplierOrganizationId, java.time.LocalDate serviceDate, BigDecimal amount) { }

    /** Idempotent. */
    @PostMapping("/reservations/{orderId}/release")
    void release(@PathVariable("orderId") UUID orderId);

    /** BUS-COMPLIANCE section 5.2 "Açık bilet": idempotent per sourceOrderId (one coupon per purchase). */
    @PostMapping("/open-tickets")
    OpenTicket issueOpenTicket(@RequestBody OpenTicketRequest request);

    record OpenTicketRequest(UUID sourceOrderId, String customerId, BigDecimal amount, String currency) { }

    record OpenTicket(String code, BigDecimal amount, String currency, java.time.LocalDateTime validUntil, boolean used,
                      UUID sourceOrderId) { }

    /** FLIGHT-AGENT-CONTRACT.md section 1.1: the fee a new order charges per passenger and leg. */
    @org.springframework.web.bind.annotation.GetMapping("/service-fees/{vertical}")
    ServiceFee serviceFee(@PathVariable("vertical") String vertical);

    record ServiceFee(String vertical, BigDecimal amount, String currency, boolean enabled) {
        public BigDecimal effective() { return enabled && amount != null ? amount : BigDecimal.ZERO; }
    }

    record QuoteRequest(String vertical, UUID supplierOrganizationId, BigDecimal grossAmount, String currency,
                        String customerId, String promoCode, UUID orderId, java.time.LocalDate serviceDate,
                        Boolean international) {
        public QuoteRequest(String vertical, UUID supplierOrganizationId, BigDecimal grossAmount, String currency,
                            String customerId, String promoCode, UUID orderId, java.time.LocalDate serviceDate) {
            this(vertical, supplierOrganizationId, grossAmount, currency, customerId, promoCode, orderId, serviceDate, null);
        }

        public QuoteRequest(String vertical, UUID supplierOrganizationId, BigDecimal grossAmount, String currency,
                            String customerId, String promoCode, UUID orderId) {
            this(vertical, supplierOrganizationId, grossAmount, currency, customerId, promoCode, orderId, null);
        }
    }
}
