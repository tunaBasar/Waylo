package com.waylo.packagebookingservice.dto;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * PERSONA-FIXES-CONTRACT.md 12.11: one payer's part of a refund of a split order (from payment-service's stored allocation
 * rows). displayName is the crm display name ("Ece K."), null when crm is down.
 */
public record PayerRefund(UUID userId, String displayName, BigDecimal amount) {}
