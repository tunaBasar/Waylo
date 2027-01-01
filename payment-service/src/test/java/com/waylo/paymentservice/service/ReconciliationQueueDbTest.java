package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.ReconciliationStatus;
import com.waylo.paymentservice.repository.PaymentReconciliationRepository;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** D136 5 (Okan 01.01.2027): a finding closed with a note leaves the "Manuel inceleme" queue; one with a plain note stays. */
class ReconciliationQueueDbTest extends PayoutDbSupport {

    private UUID finding() {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO payment_reconciliations (id, payment_intent_id, order_id, intent_status, status, detail) VALUES (?,?,?,'AUTHORIZED','MANUAL_REVIEW','x')",
                id, UUID.randomUUID(), UUID.randomUUID());
        return id;
    }

    private void note(UUID rec, boolean closes) {
        jdbc.update("INSERT INTO reconciliation_notes (id, reconciliation_id, author_id, author_name, note, closes) VALUES (?,?,?,?,?,?)",
                UUID.randomUUID(), rec, UUID.randomUUID(), "okan@waylo.example", "kontrol edildi", closes);
    }

    @Test
    void closedFindingsLeaveTheQueue_openOnesStay() {
        UUID closed = finding(), noted = finding(), plain = finding();
        note(closed, false);
        note(closed, true);
        note(noted, false);

        var open = bean(PaymentReconciliationRepository.class).searchOpen(ReconciliationStatus.MANUAL_REVIEW, PageRequest.of(0, 1000))
                .getContent().stream().map(r -> r.getId()).toList();
        assertThat(open).contains(noted, plain).doesNotContain(closed);
        // the full list (with its status filter) still shows the closed one
        assertThat(bean(PaymentReconciliationRepository.class).search(ReconciliationStatus.MANUAL_REVIEW, PageRequest.of(0, 1000))
                .getContent().stream().map(r -> r.getId()).toList()).contains(closed);
    }
}
