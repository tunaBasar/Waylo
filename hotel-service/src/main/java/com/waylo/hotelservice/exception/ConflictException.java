package com.waylo.hotelservice.exception;

/** A state conflict reported as HTTP 409 with a stable code (e.g. HOLD_NOT_EXTENDABLE). */
public class ConflictException extends RuntimeException {

    private final String code;

    public ConflictException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() { return code; }
}
