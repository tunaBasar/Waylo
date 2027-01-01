package com.waylo.paymentservice.domain;

/**
 * D136 (Okan 01.01.2027): every value escrow_items.settlement_reason may hold (chk_escrow_settlement_reason) and whether
 * the company may withdraw a RELEASED item with it. A new reason must be decided here by a person:
 * SettlementReasonTest walks every value against the real balance query (EscrowItemRepository.COMPANY_MONEY) and
 * against the database constraint, so a missing or wrong decision fails the build.
 */
public enum SettlementReason {
    /** QR redemption at the supplier (hotel, car, bus) or an own flight released at ticketing by the seller itself. */
    REDEMPTION(true),
    /** The guest did not come; the company keeps its share. */
    NO_SHOW(true),
    /** Cancelled without a refund to the customer; the company keeps its share. */
    CANCEL_NO_REFUND(true),
    /** Refunded to the customer (status REFUNDED); nothing to withdraw. */
    CANCEL_REFUND(false),
    /** Bus ticket turned into an open ticket: the company got nothing. */
    CANCEL_OPEN_TICKET(false),
    /** DUFFEL ticket: the money went to SUPPLIER_SETTLEMENT, Waylo owes it to the airline, never the company's. */
    TICKETING(false);

    private final boolean companyMayWithdraw;

    SettlementReason(boolean companyMayWithdraw) { this.companyMayWithdraw = companyMayWithdraw; }

    public boolean companyMayWithdraw() { return companyMayWithdraw; }
}
