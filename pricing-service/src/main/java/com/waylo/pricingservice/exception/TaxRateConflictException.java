package com.waylo.pricingservice.exception;

/** 409 with a stable code (TAX_RATE_IN_EFFECT, TAX_RATE_BACKDATED, TAX_RATE_DUPLICATE) in the error field. */
public class TaxRateConflictException extends RuntimeException {

    private final String code;

    public TaxRateConflictException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() { return code; }
}
