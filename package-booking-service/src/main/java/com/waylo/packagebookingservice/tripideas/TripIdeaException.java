package com.waylo.packagebookingservice.tripideas;

/** TRIP-BUDGET-CONTRACT (D141): a refused trip-ideas request with its HTTP status and error code. */
public class TripIdeaException extends RuntimeException {
    private final int status;
    private final String code;

    public TripIdeaException(int status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public int status() { return status; }

    public String code() { return code; }
}
