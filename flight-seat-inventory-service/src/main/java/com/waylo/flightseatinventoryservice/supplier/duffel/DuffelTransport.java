package com.waylo.flightseatinventoryservice.supplier.duffel;

/** Raw HTTP to Duffel, so request building and error mapping are testable with recorded JSON (no network). */
public interface DuffelTransport {

    record Response(int status, String body) {}

    /**
     * Sends one request; {@code pathAndQuery} starts with '/', {@code jsonBody} null for GET.
     * Throws {@link DuffelApiException} with status 0 on timeout or connection failure.
     */
    Response send(String method, String pathAndQuery, String jsonBody);

    /** True with a duffel_test_ token: every offer and order is a test booking, no real ticket (fox 08.12). */
    default boolean testMode() { return true; }
}
