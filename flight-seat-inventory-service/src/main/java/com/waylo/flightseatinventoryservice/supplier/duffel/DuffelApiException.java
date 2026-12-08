package com.waylo.flightseatinventoryservice.supplier.duffel;

/**
 * A Duffel call that did not succeed. status 0 = timeout or connection failure (the outcome is unknown).
 * code/type/message come from Duffel's {"errors":[...]} body; they never contain the access token.
 */
public class DuffelApiException extends RuntimeException {

    private final int status;
    private final String code;
    private final String type;

    public DuffelApiException(int status, String type, String code, String message, Throwable cause) {
        super(message, cause);
        this.status = status;
        this.type = type;
        this.code = code;
    }

    public int status() { return status; }
    public String code() { return code; }
    public String type() { return type; }

    /** Timeout, connection failure, 429 or 5xx: Duffel could not answer (DUFFEL-ADAPTER-CONTRACT.md 3.3). */
    public boolean unavailable() { return status == 0 || status == 429 || status >= 500; }

    /** The request may have been executed at Duffel (timeout or 5xx): never retried blindly. */
    public boolean outcomeUnknown() { return status == 0 || status >= 500; }
}
