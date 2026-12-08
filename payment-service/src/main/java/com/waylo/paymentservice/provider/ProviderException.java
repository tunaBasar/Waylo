package com.waylo.paymentservice.provider;

/**
 * A provider call failed. {@code code} is the provider's error code (iyzico errorCode) or null when the provider could not
 * be reached; {@link #unavailable()} is true then (network error or 5xx, customer text PROVIDER_UNAVAILABLE).
 */
public class ProviderException extends RuntimeException {

    private final String code;
    private final boolean unavailable;

    public ProviderException(String message) { this(null, message, null, true); }
    public ProviderException(String message, Throwable cause) { this(null, message, cause, true); }

    private ProviderException(String code, String message, Throwable cause, boolean unavailable) {
        super(message, cause);
        this.code = code;
        this.unavailable = unavailable;
    }

    /** The provider answered with an error (iyzico status=failure). The message is the provider's errorMessage. */
    public static ProviderException rejected(String code, String message) {
        return new ProviderException(code, message, null, false);
    }

    public String getCode() { return code; }
    public boolean unavailable() { return unavailable; }
}
