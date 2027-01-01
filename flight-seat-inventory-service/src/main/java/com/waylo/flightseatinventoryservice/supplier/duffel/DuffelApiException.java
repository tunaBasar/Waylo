package com.waylo.flightseatinventoryservice.supplier.duffel;

/**
 * A Duffel call that did not succeed. status 0 = timeout or connection failure (the outcome is unknown).
 * code/type/message come from Duffel's {"errors":[...]} body; they never contain the access token.
 */
public class DuffelApiException extends RuntimeException {

    private final int status;
    private final String code;
    private final String type;
    /** i2-4: Duffel's source.pointer ("/data/passengers/2/born_on") or source.field ("born_on"), null when none. */
    private final String pointer;

    public DuffelApiException(int status, String type, String code, String message, Throwable cause) {
        this(status, type, code, message, cause, null);
    }

    public DuffelApiException(int status, String type, String code, String message, Throwable cause, String pointer) {
        super(message, cause);
        this.status = status;
        this.type = type;
        this.code = code;
        this.pointer = pointer;
    }

    public String pointer() { return pointer; }

    public int status() { return status; }
    public String code() { return code; }
    public String type() { return type; }

    /** Timeout, connection failure, 429 or 5xx: Duffel could not answer (DUFFEL-ADAPTER-CONTRACT.md 3.3). */
    public boolean unavailable() { return status == 0 || status == 429 || status >= 500; }

    /** The request may have been executed at Duffel (timeout or 5xx): never retried blindly. */
    public boolean outcomeUnknown() { return status == 0 || status >= 500; }
}
