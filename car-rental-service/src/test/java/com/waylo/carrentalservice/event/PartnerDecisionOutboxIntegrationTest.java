package com.waylo.carrentalservice.event;

import org.apache.kafka.clients.producer.ProducerRecord;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.support.SendResult;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * PERSONA-FIXES 6.2: the outbox against the real Flyway schema. The row is written in the decision's transaction (as the
 * waylo_app role the application transactions run under) and rolled back with it; the relay publishes a committed row once
 * with the partnerDecision type token notification-service maps.
 */
@Testcontainers
class PartnerDecisionOutboxIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static JdbcTemplate jdbc;
    static TransactionTemplate tx;

    @BeforeAll
    static void migrate() {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        DriverManagerDataSource ds = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        jdbc = new JdbcTemplate(ds);
        tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
    }

    @BeforeEach
    void clean() {
        jdbc.update("DELETE FROM outbox_event");
    }

    private static PartnerDecisionEvent decision(UUID org) {
        return new PartnerDecisionEvent(org, "DOCUMENT", "Vergi levhası", "REJECTED", "Belge okunmuyor", "/partner/documents");
    }

    private static int rows() {
        Integer n = jdbc.queryForObject("SELECT count(*) FROM outbox_event", Integer.class);
        return n == null ? 0 : n;
    }

    @Test
    void rowCommitsWithTheDecisionTransaction() {
        UUID org = UUID.randomUUID();
        tx.executeWithoutResult(s -> {
            jdbc.execute("SET LOCAL ROLE waylo_app");
            decision(org).writeTo(new OutboxWriter(jdbc));
        });
        assertThat(rows()).isEqualTo(1);
        var row = jdbc.queryForMap("SELECT topic, event_key, type_id, payload FROM outbox_event");
        assertThat(row.get("topic")).isEqualTo("partner-events");
        assertThat(row.get("event_key")).isEqualTo(org.toString());
        assertThat(row.get("type_id")).isEqualTo("partnerDecision");
        assertThat((String) row.get("payload")).contains("\"eventType\":\"PARTNER_DECISION\"")
                .contains("\"decision\":\"REJECTED\"").contains("Vergi levhası");
    }

    @Test
    void rowRollsBackWithTheDecisionTransaction() {
        assertThatThrownBy(() -> tx.executeWithoutResult(s -> {
            jdbc.execute("SET LOCAL ROLE waylo_app");
            decision(UUID.randomUUID()).writeTo(new OutboxWriter(jdbc));
            throw new IllegalStateException("decision failed after the event was written");
        })).isInstanceOf(IllegalStateException.class);
        assertThat(rows()).isZero();
    }

    @Test
    @SuppressWarnings("unchecked")
    void relayPublishesACommittedRowOnce() {
        tx.executeWithoutResult(s -> decision(UUID.randomUUID()).writeTo(new OutboxWriter(jdbc)));
        KafkaTemplate<String, String> kafka = mock(KafkaTemplate.class);
        when(kafka.send(any(ProducerRecord.class))).thenReturn(CompletableFuture.completedFuture(mock(SendResult.class)));
        OutboxRelay relay = new OutboxRelay(jdbc, kafka, 50, 1000);
        relay.relay();
        relay.relay();

        ArgumentCaptor<ProducerRecord<String, String>> rec = ArgumentCaptor.forClass(ProducerRecord.class);
        verify(kafka, times(1)).send(rec.capture());
        assertThat(rec.getValue().topic()).isEqualTo("partner-events");
        assertThat(new String(rec.getValue().headers().lastHeader("__TypeId__").value(), StandardCharsets.UTF_8))
                .isEqualTo("partnerDecision");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM outbox_event WHERE published_at IS NULL", Integer.class)).isZero();
    }
}
