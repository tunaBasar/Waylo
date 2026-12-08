package com.waylo.packagebookingservice.dto;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * GET /api/orders/{orderId}/items/{itemId}/cancel-quote (DUFFEL-ADAPTER-CONTRACT.md 3.5). refundTry is what the customer
 * gets back (sale rate, rounded down; the service fee stays, D81); supplierRefund in supplierCurrency is what the airline
 * returns to the Duffel balance. message: the airline-credits text, else null.
 */
public record CancelQuoteResponse(String quoteId, BigDecimal refundTry, String refundTo, Instant expiresAt,
                                  BigDecimal supplierRefund, String supplierCurrency, String message) {}
