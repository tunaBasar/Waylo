package com.waylo.paymentservice.repository;

import com.waylo.paymentservice.domain.ReconciliationNote;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface ReconciliationNoteRepository extends JpaRepository<ReconciliationNote, UUID> {

    /** All notes of a page of findings in one statement, oldest first. */
    List<ReconciliationNote> findByReconciliationIdInOrderByCreatedAtAscIdAsc(Collection<UUID> reconciliationIds);
}
