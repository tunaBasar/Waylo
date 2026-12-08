package com.waylo.pricingservice.dto;

import java.math.BigDecimal;

/** One tax inside an inclusive price: type (KDV, KONAKLAMA_VERGISI), rate (0.10 = 10 %) and amount in the price currency. */
public record TaxLine(String type, BigDecimal rate, BigDecimal amount) {}
