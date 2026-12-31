package com.waylo.notificationservice.listener;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.waylo.notificationservice.client.PackageBookingServiceClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 7.1: the company invoice lines of the order confirmation mail, read from the order's snapshot
 * (package-booking-service /internal/orders/{id}/invoice). Fails soft: a failed lookup leaves the block out, the
 * confirmation is never held back. Values are never logged.
 */
@Component
public class OrderInvoiceMail {

    private static final Logger log = LoggerFactory.getLogger(OrderInvoiceMail.class);

    private final PackageBookingServiceClient client;

    public OrderInvoiceMail(PackageBookingServiceClient client) {
        this.client = client;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Invoice(String kind, String title, String taxOffice, String taxNumber, String address, String email) {}

    public String text(UUID orderId) {
        if (orderId == null) return "";
        try {
            PackageBookingServiceClient.InvoiceEnvelope env = client.getInvoice(orderId);
            return text(env == null ? null : env.data());
        } catch (RuntimeException ex) {
            log.warn("Invoice lookup failed for orderId={}", orderId);
            return "";
        }
    }

    /** Empty for Bireysel or a missing snapshot. */
    static String text(Invoice i) {
        if (i == null || !"COMPANY".equals(i.kind())) return "";
        StringBuilder sb = new StringBuilder("\nFatura: Kurumsal\n");
        line(sb, "Unvan", i.title());
        line(sb, "Vergi dairesi", i.taxOffice());
        line(sb, "Vergi numarası", i.taxNumber());
        line(sb, "Fatura adresi", i.address());
        line(sb, "Fatura e-postası", i.email());
        sb.append("  Faturayı Waylo değil, hizmeti satan firma düzenler ve bu bilgilerle size gönderir.\n");
        return sb.toString();
    }

    private static void line(StringBuilder sb, String label, String value) {
        if (value != null && !value.isBlank()) sb.append("  ").append(label).append(": ").append(value.trim()).append("\n");
    }
}
