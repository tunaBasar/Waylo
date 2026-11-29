package com.waylo.packagebookingservice.exception;

/** Split bill state or dependency error with an explicit HTTP status (409 state conflicts, 503 crm unavailable). */
public class SplitException extends RuntimeException {

    private final int status;
    private final String code;

    public SplitException(int status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public int getStatus() { return status; }
    public String getCode() { return code; }
}
