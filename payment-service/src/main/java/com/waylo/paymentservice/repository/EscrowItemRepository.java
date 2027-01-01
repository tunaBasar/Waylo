package com.waylo.paymentservice.repository;

import com.waylo.paymentservice.domain.EscrowItem;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EscrowItemRepository extends JpaRepository<EscrowItem, UUID> {

    /**
     * An open-ticket item (CANCEL_OPEN_TICKET) is RELEASED but the partner is never paid for it: the money is the customer's
     * coupon (OPEN_TICKET_LIABILITY), so its supplier_amount is no payout and its stopaj is never booked (IYZICO-CONTRACT.md 9.1).
     */
    String NOT_OPEN_TICKET = "and (e.settlementReason is null or e.settlementReason <> 'CANCEL_OPEN_TICKET') ";

    /**
     * D136 (Okan 01.01.2027): what the company may withdraw. Besides an open-ticket release (the company got nothing), a
     * TICKETING release (DUFFEL: the money went to SUPPLIER_SETTLEMENT, Waylo owes it to the airline) is never the company's:
     * the live flight seller showed 344.163,35 TL of airline money as withdrawable. By settlement reason, not by org id.
     */
    // must list exactly the SettlementReason values with companyMayWithdraw() == false (SettlementReasonTest)
    String COMPANY_MONEY = "and (e.settlementReason is null or e.settlementReason not in ('CANCEL_OPEN_TICKET', 'TICKETING', 'CANCEL_REFUND')) ";

    /**
     * IYZICO-CONTRACT.md 9.1 report: items whose withholding was booked at a release in [from, to) and not reversed in the
     * release month. An open-ticket release (the partner got nothing) books no withholding.
     */
    @Query("select e from EscrowItem e where e.withholdingTaxAmount > 0 and e.releasedAt >= :from and e.releasedAt < :to "
            + "and e.withholdingReversedAt is null and (e.settlementReason is null or e.settlementReason <> 'CANCEL_OPEN_TICKET') "
            + "order by e.releasedAt")
    List<EscrowItem> findWithheldReleasedBetween(@Param("from") java.time.Instant from, @Param("to") java.time.Instant to);

    Optional<EscrowItem> findByOrderItemId(UUID orderItemId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select e from EscrowItem e where e.orderItemId = :orderItemId")
    Optional<EscrowItem> findByOrderItemIdForUpdate(@Param("orderItemId") UUID orderItemId);

    List<EscrowItem> findByPaymentIntentId(UUID paymentIntentId);

    List<EscrowItem> findByOrderId(UUID orderId);

    @Query("select e from EscrowItem e where e.supplierOrganizationId = :orgId and e.heldAt >= :fromTs and e.heldAt < :toTs order by e.heldAt desc")
    List<EscrowItem> findForSupplier(@Param("orgId") UUID orgId, @Param("fromTs") java.time.Instant fromTs,
                                     @Param("toTs") java.time.Instant toTs);

    /**
     * [currency, sum(supplier_amount - provider_settled_amount)] RELEASED and past the holdback cutoff: the payout wallet owes
     * only what the provider did not pay the sub-merchant itself (IYZICO-CONTRACT.md 4.2; TEST: provider part 0).
     */
    @Query("select e.currency, coalesce(sum(e.supplierAmount - e.providerSettledAmount), 0) from EscrowItem e " +
            "where e.supplierOrganizationId = :orgId and e.status = com.waylo.paymentservice.domain.EscrowStatus.RELEASED " +
            "and e.releasedAt <= :cutoff " + COMPANY_MONEY + "group by e.currency")
    List<Object[]> eligibleReleasedByCurrency(@Param("orgId") UUID orgId, @Param("cutoff") java.time.Instant cutoff);

    @Query("select e.currency, coalesce(sum(e.supplierAmount - e.providerSettledAmount), 0) from EscrowItem e " +
            "where e.supplierOrganizationId = :orgId and e.status = com.waylo.paymentservice.domain.EscrowStatus.RELEASED " +
            "and e.releasedAt > :cutoff " + COMPANY_MONEY + "group by e.currency")
    List<Object[]> releasedInHoldbackByCurrency(@Param("orgId") UUID orgId, @Param("cutoff") java.time.Instant cutoff);

    @Query("select e.currency, coalesce(sum(e.supplierAmount - e.providerSettledAmount), 0) from EscrowItem e " +
            "where e.supplierOrganizationId = :orgId and e.status = com.waylo.paymentservice.domain.EscrowStatus.HELD group by e.currency")
    List<Object[]> heldByCurrency(@Param("orgId") UUID orgId);

    /**
     * [currency, sum(credit - debit)] of SUPPLIER_PAYABLE ledger rows of this organization's items (reconciliation, ledger has
     * no org column). The debits are the provider's own transfers to the sub-merchant (4.2, SUPPLIER_PAYABLE -> SUPPLIER_PAID).
     */
    @Query(value = "select l.currency, coalesce(sum(l.credit_amount - l.debit_amount), 0) from ledger_entries l " +
            "join escrow_items e on e.order_item_id = l.order_item_id " +
            "where e.supplier_organization_id = :orgId and l.account = 'SUPPLIER_PAYABLE' group by l.currency", nativeQuery = true)
    List<Object[]> ledgerSupplierPayableByCurrency(@Param("orgId") UUID orgId);

    /** D136: every organization with a released item (the balance check walks them). */
    @Query("select distinct e.supplierOrganizationId from EscrowItem e where e.status = com.waylo.paymentservice.domain.EscrowStatus.RELEASED "
            + "and e.supplierOrganizationId is not null")
    List<UUID> findOrganizationsWithReleased();

    /** 5: released items whose refund the provider refused ("İade iyzico panelinden yapılmalı"). */
    List<EscrowItem> findByRefundNeedsAdminTrueOrderByReleasedAtAsc();
}
