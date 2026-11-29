package com.waylo.packagebookingservice.exception;

/** 400 INVALID_IDENTITY / DUPLICATE_IDENTITY for bus passengers. The message never contains the identity value. */
public class InvalidIdentityException extends RuntimeException {
    private final String code;
    public InvalidIdentityException(String code, String message) { super(message); this.code = code; }
    public String getCode() { return code; }
}
