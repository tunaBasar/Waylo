package com.waylo.flightseatinventoryservice.exception;

public class ServiceUnavailableException extends RuntimeException {

    private final String code;

    public ServiceUnavailableException(String message, Throwable cause) {
        this("SERVICE_UNAVAILABLE", message, cause);
    }

    /** For a supplier outage: code SUPPLIER_UNAVAILABLE (DUFFEL-ADAPTER-CONTRACT.md 3.3). */
    public ServiceUnavailableException(String code, String message, Throwable cause) {
        super(message, cause);
        this.code = code;
    }

    public String getCode() { return code; }
}
