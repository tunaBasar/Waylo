package com.waylo.crmservice.exception;

import org.springframework.http.HttpStatus;

/**
 * DECISIONS-3112-CONTRACT 7.2 to 7.4 errors with the field they belong to (same body as TravellerException: status, error,
 * message, field). Messages never contain passenger or contact values.
 */
public class GroupRequestException extends TravellerException {

    public GroupRequestException(HttpStatus status, String code, String field, String message) {
        super(status, code, field, message);
    }

    public static GroupRequestException invalid(String field, String message) {
        return new GroupRequestException(HttpStatus.UNPROCESSABLE_ENTITY, "GROUP_REQUEST_INVALID", field, message);
    }

    public static GroupRequestException conflict(String code, String message) {
        return new GroupRequestException(HttpStatus.CONFLICT, code, null, message);
    }
}
