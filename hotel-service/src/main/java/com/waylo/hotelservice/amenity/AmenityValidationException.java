package com.waylo.hotelservice.amenity;

/** 400 with its own error code (INVALID_AMENITY): unknown code, wrong level or a number out of range. */
public class AmenityValidationException extends RuntimeException {

    private final String code;

    public AmenityValidationException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() {
        return code;
    }
}
