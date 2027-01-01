package com.waylo.paymentservice.repository;

import com.waylo.paymentservice.domain.LedgerEntry;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/** Only reads and inserts are exposed. Update/delete are additionally blocked by a database trigger. */
public interface LedgerEntryRepository extends JpaRepository<LedgerEntry, UUID> {

    List<LedgerEntry> findByOrderIdOrderByOccurredAtAscEntryIdAsc(UUID orderId);

    /**
     * D145 follow-up: [order_id, currency, pending] of splits that are over (the order's escrow exists, or no share intent
     * of it still holds money) while SPLIT_SHARE_PENDING is not zero. Must be empty.
     */
    @Query(value = "select l.order_id, l.currency, sum(l.credit_amount - l.debit_amount) from ledger_entries l"
            + " where l.account = 'SPLIT_SHARE_PENDING' group by l.order_id, l.currency"
            + " having sum(l.credit_amount - l.debit_amount) <> 0 and (exists (select 1 from escrow_items e where e.order_id = l.order_id)"
            + " or not exists (select 1 from payment_intents p where p.order_id = l.order_id and p.share_id is not null"
            + " and p.status = 'AUTHORIZED'))", nativeQuery = true)
    List<Object[]> splitPendingLeftOver();

    @Query("select coalesce(sum(e.debitAmount) - sum(e.creditAmount), 0) from LedgerEntry e where e.orderId = :orderId")
    BigDecimal balanceOfOrder(@Param("orderId") UUID orderId);

    @Override
    default void delete(LedgerEntry entity) { throw new UnsupportedOperationException("ledger is append-only"); }

    @Override
    default void deleteAll() { throw new UnsupportedOperationException("ledger is append-only"); }

    @Override
    default void deleteById(UUID id) { throw new UnsupportedOperationException("ledger is append-only"); }

    @Override
    default void deleteAll(Iterable<? extends LedgerEntry> entities) { throw new UnsupportedOperationException("ledger is append-only"); }

    @Override
    default void deleteAllById(Iterable<? extends UUID> ids) { throw new UnsupportedOperationException("ledger is append-only"); }

    @Override
    default void deleteAllInBatch() { throw new UnsupportedOperationException("ledger is append-only"); }

    @Override
    default void deleteAllInBatch(Iterable<LedgerEntry> entities) { throw new UnsupportedOperationException("ledger is append-only"); }

    @Override
    default void deleteAllByIdInBatch(Iterable<UUID> ids) { throw new UnsupportedOperationException("ledger is append-only"); }
}
