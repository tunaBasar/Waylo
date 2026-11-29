package com.waylo.flightservice.exception;

/** Invalid search text (maps to 400 INVALID_QUERY). */
public class InvalidQueryException extends RuntimeException {

    public InvalidQueryException(String message) {
        super(message);
    }
}
