package com.waylo.crmservice.exception;

import org.springframework.http.HttpStatus;

/**
 * Saved traveller errors: 422 TRAVELLER_INVALID (with the field), 409 TRAVELLER_LIMIT, 409 TRAVELLER_EXISTS.
 * Messages never contain an identity number.
 */
public class TravellerException extends RuntimeException {

    private final HttpStatus status;
    private final String code;
    private final String field;

    public TravellerException(HttpStatus status, String code, String field, String message) {
        super(message);
        this.status = status;
        this.code = code;
        this.field = field;
    }

    public static TravellerException invalid(String field, String message) {
        return new TravellerException(HttpStatus.UNPROCESSABLE_ENTITY, "TRAVELLER_INVALID", field, message);
    }

    public HttpStatus getStatus() { return status; }
    public String getCode() { return code; }
    public String getField() { return field; }
}
