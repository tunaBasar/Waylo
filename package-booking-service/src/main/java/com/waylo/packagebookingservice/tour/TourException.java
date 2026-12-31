package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.exception.SplitException;

/**
 * DECISIONS-3112-CONTRACT 8: an error of the tour domain with its HTTP status and code (handled like SplitException,
 * also inside a package order). Messages name the field or the passenger number, never an identity value.
 */
public class TourException extends SplitException {

    public TourException(int status, String code, String message) {
        super(status, code, message);
    }

    public static TourException notFound() {
        return new TourException(404, "TOUR_NOT_FOUND", "Tour not found");
    }

    public static TourException invalid(String field, String message) {
        return new TourException(422, "TOUR_INVALID", field + ": " + message);
    }

    public static TourException state(String message) {
        return new TourException(409, "TOUR_STATE", message);
    }
}
