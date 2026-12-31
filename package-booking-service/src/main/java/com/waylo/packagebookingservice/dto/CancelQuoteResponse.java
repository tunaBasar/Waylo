package com.waylo.packagebookingservice.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * GET /api/orders/{orderId}/items/{itemId}/cancel-quote (DUFFEL-ADAPTER-CONTRACT.md 3.5). refundTry is what the customer
 * gets back (sale rate, rounded down; the service fee stays, D81); supplierRefund in supplierCurrency is what the airline
 * returns to the Duffel balance. message: the airline-credits text, else null. payerRefunds (PERSONA-FIXES-CONTRACT.md
 * 12.11): every payer's part of refundTry of a split order, empty for a single payer order.
 */
public record CancelQuoteResponse(String quoteId, BigDecimal refundTry, String refundTo, Instant expiresAt,
                                  BigDecimal supplierRefund, String supplierCurrency, String message,
                                  List<PayerRefund> payerRefunds) {
    public CancelQuoteResponse(String quoteId, BigDecimal refundTry, String refundTo, Instant expiresAt,
                               BigDecimal supplierRefund, String supplierCurrency, String message) {
        this(quoteId, refundTry, refundTo, expiresAt, supplierRefund, supplierCurrency, message, List.of());
    }
}
