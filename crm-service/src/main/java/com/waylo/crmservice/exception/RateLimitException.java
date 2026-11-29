package com.waylo.crmservice.exception;

/** Abuse limit reached: HTTP 429 with an explicit error code. */
public class RateLimitException extends RuntimeException {

    private final String code;

    public RateLimitException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() { return code; }
}
