package com.waylo.packagebookingservice.exception;

import org.springframework.http.HttpStatus;

/** Cancel refused or impossible because of the flight check-in state (409 CHECKED_IN_NOT_CANCELLABLE, 503 when checkin-service is down). */
public class CheckinStateException extends RuntimeException {

    private final String code;
    private final HttpStatus status;

    public CheckinStateException(String code, HttpStatus status, String message) {
        super(message);
        this.code = code;
        this.status = status;
    }

    public String getCode() { return code; }
    public HttpStatus getStatus() { return status; }
}
