package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.PricingClient;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.PricingUnavailableException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.UUID;

/**
 * Calls pricing-service once per order (PRICING-CONTRACT.md section 6). Without a promo code a pricing failure never
 * blocks the sale (zero discount). With a promo code it is a 503 PRICING_UNAVAILABLE so the customer's code is not dropped.
 */
@Component
public class PricingApplier {

    private static final Logger log = LoggerFactory.getLogger(PricingApplier.class);

    private final PricingClient pricingClient;
    /** LOYALTY-CONTRACT.md 3.4/4; optional so unit tests that build the applier by hand need no crm. */
    private com.waylo.packagebookingservice.client.LoyaltyClient loyaltyClient;

    public PricingApplier(PricingClient pricingClient) {
        this.pricingClient = pricingClient;
    }

    private static final java.util.Set<UUID> WARNED_WITHOUT_TAX_LINES = java.util.concurrent.ConcurrentHashMap.newKeySet();

    /**
     * IYZICO-CONTRACT.md 9.1: a HOTEL/CAR/BUS item sold at gross while pricing was unavailable has no tax lines, so its
     * stopaj base cannot split the taxes out. Asks pricing for the item's dated lines (same rates and split as a quote)
     * and stores them on the item; when pricing still does not answer, the base falls back to the sale price and a WARN
     * is logged once per item.
     */
    public void ensureTaxLines(OrderItem item) {
        if (item.getTaxLinesJson() != null && !item.getTaxLinesJson().isBlank()) return;
        String vertical = switch (item.getVertical()) {
            case HOTEL -> "OTEL";
            case CAR -> "ARAÇ";
            case BUS -> "OTOBÜS";
            case TOUR -> "TUR";
            default -> null;
        };
        if (vertical == null) return;
        java.time.LocalDate day = item.getCheckIn() != null ? item.getCheckIn()
                : item.getPickupAt() != null ? item.getPickupAt().toLocalDate()
                : item.getDepartureAt() != null ? item.getDepartureAt().atZone(java.time.ZoneId.of("Europe/Istanbul")).toLocalDate()
                : null;
        BigDecimal amount = item.getGrossAmount() != null ? item.getGrossAmount() : item.getSubtotal();
        try {
            JsonNode lines = pricingClient.taxLines(new PricingClient.TaxLinesRequest(vertical, item.getSupplierOrganizationId(), day,
                    amount));
            if (lines != null && lines.isArray() && !lines.isEmpty()) {
                item.setTaxLinesJson(lines.toString());
                return;
            }
        } catch (RuntimeException e) {
            // fall through to the WARN below
        }
        if (item.getId() == null || WARNED_WITHOUT_TAX_LINES.add(item.getId())) {
            log.warn("Order item {} ({}) has no tax lines: stopaj base falls back to the sale price", item.getId(), item.getVertical());
        }
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setLoyaltyClient(com.waylo.packagebookingservice.client.LoyaltyClient loyaltyClient) {
        this.loyaltyClient = loyaltyClient;
    }

    /**
     * LOYALTY-CONTRACT.md 3.4: reserves the points for the order (crm checks the 100-point steps, the 50 % cap against the
     * eligible total and the balance). A crm refusal is a business error for the customer; crm down is 503. Idempotent.
     */
    public void holdLoyalty(UUID customerId, UUID orderId, int points, BigDecimal eligibleTotal, String currency) {
        if (loyaltyClient == null) throw new PricingUnavailableException("Loyalty service is not configured");
        loyaltyClient.hold(new com.waylo.packagebookingservice.client.LoyaltyClient.HoldRequest(customerId, orderId, points, eligibleTotal, currency));
    }

    /** Captured payment: the held points are spent. Idempotent; a failure is logged and the next markPaid call retries. */
    public void commitLoyalty(UUID orderId) {
        if (loyaltyClient == null) return;
        try {
            loyaltyClient.commit(orderId);
        } catch (RuntimeException e) {
            log.error("Could not commit loyalty points of order {}: {}", orderId, e.getMessage());
        }
    }

    /** 4.1: the refunded share of an item's points goes back (floor; 0 TL refund gives none). Failure is logged, retry is safe. */
    public void returnLoyalty(UUID orderId, OrderItem item, BigDecimal refundAmount) {
        if (loyaltyClient == null || item.getLoyaltyPoints() == null || item.getLoyaltyPoints() <= 0
                || refundAmount == null || refundAmount.signum() <= 0) return;
        try {
            loyaltyClient.giveBack(orderId, new com.waylo.packagebookingservice.client.LoyaltyClient.ReturnRequest(item.getId(),
                    item.getLoyaltyPoints(), refundAmount, item.getSubtotal(), item.getId().toString()));
        } catch (RuntimeException e) {
            log.error("Could not return loyalty points of item {}: {}", item.getId(), e.getMessage());
        }
    }

    /** openTicketSourceOrderId/openTicketAmount: the promo was an "Açık bilet" coupon (BUS-COMPLIANCE 10.2), else null. */
    public record Priced(BigDecimal gross, BigDecimal discount, String fundedBy, BigDecimal net, BigDecimal tax,
                         String promoCode, String taxLinesJson, UUID openTicketSourceOrderId, BigDecimal openTicketAmount) {
        public Priced(BigDecimal gross, BigDecimal discount, String fundedBy, BigDecimal net, BigDecimal tax,
                      String promoCode, String taxLinesJson) {
            this(gross, discount, fundedBy, net, tax, promoCode, taxLinesJson, null, null);
        }

        public Priced(BigDecimal gross, BigDecimal discount, String fundedBy, BigDecimal net, BigDecimal tax, String promoCode) {
            this(gross, discount, fundedBy, net, tax, promoCode, null);
        }

        public static Priced none(BigDecimal gross) {
            return new Priced(gross, BigDecimal.ZERO.setScale(2), null, gross, null, null);
        }

        /** Writes the pricing columns and sets unit_amount = net. */
        public void applyTo(OrderItem item) {
            item.setGrossAmount(gross);
            item.setDiscountAmount(discount);
            item.setDiscountFundedBy(fundedBy);
            item.setNetAmount(net);
            item.setTaxAmount(tax);
            item.setTaxLinesJson(taxLinesJson);
            item.setPromoCode(promoCode);
            item.setUnitAmount(net);
            item.setOpenTicketSourceOrderId(openTicketSourceOrderId);
            item.setOpenTicketAmount(openTicketAmount);
        }
    }

    public Priced price(String vertical, UUID supplierOrganizationId, BigDecimal gross, String currency,
                        UUID customerId, String promoCode, UUID orderId) {
        return price(vertical, supplierOrganizationId, gross, currency, customerId, promoCode, orderId, null);
    }

    /** serviceDate (Istanbul date of check-in, departure or pickup) selects the tax rate; null = sale date. */
    public Priced price(String vertical, UUID supplierOrganizationId, BigDecimal gross, String currency,
                        UUID customerId, String promoCode, UUID orderId, java.time.LocalDate serviceDate) {
        return price(vertical, supplierOrganizationId, gross, currency, customerId, promoCode, orderId, serviceDate, false);
    }

    /** international: an international flight, priced without FLIGHT KDV (D93, DUFFEL-ADAPTER-CONTRACT.md 6). */
    public Priced price(String vertical, UUID supplierOrganizationId, BigDecimal gross, String currency,
                        UUID customerId, String promoCode, UUID orderId, java.time.LocalDate serviceDate,
                        boolean international) {
        String promo = promoCode == null || promoCode.isBlank() ? null : promoCode.trim();
        JsonNode quote;
        try {
            quote = pricingClient.quote(new PricingClient.QuoteRequest(vertical, supplierOrganizationId, gross, currency,
                    customerId.toString(), promo, orderId, serviceDate, international ? Boolean.TRUE : null));
        } catch (BusinessRuleException e) {
            if (promo != null) throw e;
            log.warn("Pricing rejected a no-promo quote for order {} ({}), selling at gross", orderId, e.getRuleCode());
            return Priced.none(gross);
        } catch (RuntimeException e) {
            if (promo != null) throw new PricingUnavailableException("Pricing service unavailable: " + e.getMessage());
            log.warn("Pricing unavailable for order {}, selling at gross: {}", orderId, e.getMessage());
            return Priced.none(gross);
        }
        return fromQuote(quote, gross, promo);
    }

    static Priced fromQuote(JsonNode body, BigDecimal gross, String promo) {
        JsonNode q = body != null && body.has("data") && body.get("data").isObject() ? body.get("data") : body;
        if (q == null || !q.hasNonNull("netAmount")) {
            if (promo != null) throw new PricingUnavailableException("Pricing service returned no quote");
            return Priced.none(gross);
        }
        BigDecimal discount = BigDecimal.ZERO.setScale(2);
        String fundedBy = null;
        JsonNode lines = q.get("discountLines");
        if (lines != null && lines.isArray()) {
            for (JsonNode line : lines) {
                discount = discount.add(line.get("amount").decimalValue().setScale(2, RoundingMode.HALF_EVEN));
                if (fundedBy == null && line.hasNonNull("fundedBy")) fundedBy = line.get("fundedBy").asString();
            }
        }
        if (discount.signum() == 0) fundedBy = null;
        // gross - discount = net always holds, whatever pricing-service sent
        BigDecimal net = gross.subtract(discount);
        BigDecimal tax = q.hasNonNull("taxAmount") ? q.get("taxAmount").decimalValue().setScale(2, RoundingMode.HALF_EVEN) : null;
        JsonNode tl = q.get("taxLines");
        String taxLines = tax != null && tl != null && tl.isArray() && tl.size() > 0 ? tl.toString() : null;
        UUID otSource = q.hasNonNull("openTicketSourceOrderId") ? UUID.fromString(q.get("openTicketSourceOrderId").asString()) : null;
        BigDecimal otAmount = otSource != null && q.hasNonNull("openTicketAmount")
                ? q.get("openTicketAmount").decimalValue().setScale(2, RoundingMode.HALF_EVEN) : null;
        return new Priced(gross, discount, fundedBy, net, tax, promo, taxLines, otSource, otAmount);
    }

    /** Idempotent, best effort: cancel must not depend on pricing-service. */
    public void release(UUID orderId) {
        try {
            pricingClient.release(orderId);
        } catch (RuntimeException e) {
            log.warn("Could not release promo reservation of order {}: {}", orderId, e.getMessage());
        }
        // LOYALTY 3.4: every path that gives the promo back (failed create, unpaid cancel, expiry) gives held points back too;
        // crm never releases a committed (paid) hold
        if (loyaltyClient != null) {
            try {
                loyaltyClient.release(orderId);
            } catch (RuntimeException e) {
                log.warn("Could not release loyalty hold of order {}: {}", orderId, e.getMessage());
            }
        }
    }

    /**
     * BUS-COMPLIANCE section 5.2: issues the "Açık bilet" coupon for a late bus cancellation and returns its code.
     * Idempotent per order in pricing-service; a failure propagates so the cancel can be retried (escrow is idempotent too).
     */
    public String issueOpenTicket(UUID orderId, UUID customerId, BigDecimal amount, String currency) {
        return pricingClient.issueOpenTicket(new PricingClient.OpenTicketRequest(orderId, customerId.toString(), amount, currency)).code();
    }

    /**
     * FLIGHT-AGENT-CONTRACT.md section 1.1: service fee per passenger per flight leg for a new order, or null when off or 0.
     * pricing-service down: the order fails (503), never silently without the fee the customer was shown.
     */
    public BigDecimal flightServiceFee() {
        PricingClient.ServiceFee setting = pricingClient.serviceFee("FLIGHT");
        BigDecimal fee = setting == null ? BigDecimal.ZERO : setting.effective();
        return fee.signum() > 0 ? fee.setScale(2, java.math.RoundingMode.HALF_EVEN) : null;
    }
}
