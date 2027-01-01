package com.waylo.paymentservice.domain;

/**
 * CUSTOMER_PAYMENT is the counter account of the money received from the customer (debit side of the capture), it is not in the
 * original account list but a balanced pair needs a counterparty. SUPPLIER_PAID and PROVIDER_FEE are placeholders, nothing writes
 * them yet (the provider pays the sub merchant when an item is approved, provider fees are unknown until a real provider is live).
 */
/** PLATFORM_DISCOUNT_COST: debit side, the platform bears a PLATFORM-funded promo discount (marketing cost). */
/** OPEN_TICKET_LIABILITY: credit side, a late bus cancellation kept as an "Açık bilet" coupon owed to the customer. */
/** PLATFORM_SERVICE_FEE: credit side, the flight service fee (agent model) earned by the platform at capture. */
/** OPEN_TICKET_INCOME: credit side, an expired unused coupon or the lost remainder of a bigger coupon (BUS 10.2). */
/** SUPPLIER_SETTLEMENT: credit side, a ticketed DUFFEL item's TRY value owed to the paid supplier (DUFFEL-ADAPTER-CONTRACT.md 4). */
/** WITHHOLDING_TAX_PAYABLE: credit side, e-ticaret stopajı withheld from a partner at release, owed to the tax office (IYZICO-CONTRACT.md 9). */
/**
 * SPLIT_SHARE_PENDING: credit side, "Bölüşmede bekleyen": money a payer paid for his share of a split that is not funded yet.
 * Never a company's money. Funding moves it on to the escrow, a split that ends unfunded refunds it; zero once a split is over.
 */
public enum LedgerAccount {
    CUSTOMER_PAYMENT, CUSTOMER_FUNDS_HELD, PLATFORM_COMMISSION, SUPPLIER_PAYABLE, SUPPLIER_PAID, CUSTOMER_REFUND, PROVIDER_FEE, PLATFORM_DISCOUNT_COST,
    OPEN_TICKET_LIABILITY, PLATFORM_SERVICE_FEE, OPEN_TICKET_INCOME, SUPPLIER_SETTLEMENT, WITHHOLDING_TAX_PAYABLE,
    SPLIT_SHARE_PENDING
}
