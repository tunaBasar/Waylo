package com.waylo.flightseatinventoryservice.exception;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

/**
 * Kayıt bulunamadı durumu için özel istisna sınıfı.
 */
@ResponseStatus(HttpStatus.NOT_FOUND)
public class ResourceNotFoundException extends RuntimeException {

    /** Error code of the response body; NOT_FOUND unless a specific code is given. */
    private final String code;

    public ResourceNotFoundException(String message) {
        super(message);
        this.code = "NOT_FOUND";
    }

    /** 404 with a specific error code, e.g. SEAT_MAP_NOT_AVAILABLE (SEAT-MAP-CONTRACT.md 6.2). */
    public ResourceNotFoundException(String code, String message, boolean coded) {
        super(message);
        this.code = code;
    }

    public String getCode() { return code; }
    
    public ResourceNotFoundException(String message, Throwable cause) {
        super(message, cause);
        this.code = "NOT_FOUND";
    }
}