package com.waylo.crmservice.exception;

/** 400 with a specific error code (e.g. PRICE_ALERT_INVALID). */
public class InvalidRequestException extends RuntimeException {

    private final String code;

    public InvalidRequestException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() { return code; }
}
