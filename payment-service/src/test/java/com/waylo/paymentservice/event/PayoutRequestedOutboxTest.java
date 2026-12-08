package com.waylo.paymentservice.event;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/** D78: PAYOUT_REQUESTED goes through the outbox with its own type token and no IBAN data. */
class PayoutRequestedOutboxTest {

    @Test
    void payoutRequested_usesItsTokenAndCarriesNoIban() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        PaymentEventPublisher publisher = new PaymentEventPublisher(new OutboxWriter(jdbc));
        UUID payoutId = UUID.randomUUID();
        UUID org = UUID.randomUUID();
        publisher.publishPayoutRequested(new PayoutRequestedEvent(payoutId, org, "Deniz Otel", new BigDecimal("5000.00"), "TRY",
                Instant.parse("2026-12-08T08:00:00Z")));

        ArgumentCaptor<Object> args = ArgumentCaptor.forClass(Object.class);
        verify(jdbc).update(contains("INSERT INTO outbox_event"), args.capture(), args.capture(), args.capture(),
                args.capture(), args.capture(), args.capture(), args.capture(), args.capture());
        List<Object> v = args.getAllValues();
        assertThat(v.get(1)).isEqualTo("PAYOUT");
        assertThat(v.get(2)).isEqualTo(payoutId.toString());
        assertThat(v.get(3)).isEqualTo("payment-events");
        assertThat(v.get(4)).isEqualTo(org.toString());
        assertThat(v.get(5)).isEqualTo("payoutRequested");
        assertThat((String) v.get(6)).contains("\"eventType\":\"PAYOUT_REQUESTED\"").contains("Deniz Otel").doesNotContain("iban");
        assertThat(com.waylo.paymentservice.config.KafkaProducerConfig.TYPE_MAPPINGS)
                .contains("payoutRequested:com.waylo.paymentservice.event.PayoutRequestedEvent");
    }
}
