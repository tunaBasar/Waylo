package com.waylo.flightseatinventoryservice.exception;

/** 400 with a specific error code (e.g. INVALID_AIRPORT, INVALID_DATE_RANGE). */
public class BadRequestException extends RuntimeException {

    private final String code;

    public BadRequestException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() { return code; }
}
