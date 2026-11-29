package com.waylo.hotelservice.discovery;

/** 400 with a specific error code (CITY_REQUIRED, INVALID_GUESTS, INVALID_DATES, ...). */
public class DiscoveryValidationException extends RuntimeException {

    private final String code;

    public DiscoveryValidationException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() { return code; }
}
