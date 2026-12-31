package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.PackageBookingServiceClient;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class OrderInvoiceMailTest {

    @Test
    void company_invoice_lines_and_issuer_note() {
        String t = OrderInvoiceMail.text(new OrderInvoiceMail.Invoice("COMPANY", "Örnek Turizm A.Ş.", "Kadıköy", "1234567890",
                "Moda Cad. 1", "muhasebe@ornek.com.tr"));
        assertThat(t).contains("Fatura: Kurumsal").contains("Unvan: Örnek Turizm A.Ş.").contains("Vergi numarası: 1234567890")
                .contains("Faturayı Waylo değil, hizmeti satan firma düzenler");
    }

    @Test
    void personal_or_missing_or_failed_lookup_gives_nothing() {
        assertThat(OrderInvoiceMail.text((OrderInvoiceMail.Invoice) null)).isEmpty();
        assertThat(OrderInvoiceMail.text(new OrderInvoiceMail.Invoice("PERSONAL", null, null, null, null, null))).isEmpty();
        PackageBookingServiceClient client = mock(PackageBookingServiceClient.class);
        when(client.getInvoice(any())).thenThrow(new RuntimeException("down"));
        assertThat(new OrderInvoiceMail(client).text(UUID.randomUUID())).isEmpty();
    }
}
