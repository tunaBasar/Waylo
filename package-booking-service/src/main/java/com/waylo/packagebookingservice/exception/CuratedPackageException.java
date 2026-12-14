package com.waylo.packagebookingservice.exception;

/**
 * D118 (CURATED-PACKAGES-CONTRACT.md 4.6) error with its HTTP status and code. {@code field} is set for PACKAGE_INVALID and
 * returned as {@code details.field} of the ErrorResponse.
 */
public class CuratedPackageException extends RuntimeException {

    public static final String NOT_FOUND = "PACKAGE_NOT_FOUND";
    public static final String INVALID = "PACKAGE_INVALID";
    public static final String NOT_EDITABLE = "PACKAGE_NOT_EDITABLE";
    public static final String STATE = "PACKAGE_STATE";
    public static final String LIMIT = "PACKAGE_LIMIT";
    public static final String UNAVAILABLE = "PACKAGE_UNAVAILABLE";

    private final int status;
    private final String code;
    private final String field;

    public CuratedPackageException(int status, String code, String message, String field) {
        super(message);
        this.status = status;
        this.code = code;
        this.field = field;
    }

    public static CuratedPackageException notFound() {
        return new CuratedPackageException(404, NOT_FOUND, "Curated package not found", null);
    }

    public static CuratedPackageException invalid(String field, String message) {
        return new CuratedPackageException(422, INVALID, message, field);
    }

    public static CuratedPackageException notEditable() {
        return new CuratedPackageException(409, NOT_EDITABLE, "Package cannot be edited in its current state", null);
    }

    public static CuratedPackageException state(String message) {
        return new CuratedPackageException(409, STATE, message, null);
    }

    public static CuratedPackageException limit() {
        return new CuratedPackageException(409, LIMIT, "An organization may have at most 50 packages that are not archived", null);
    }

    public static CuratedPackageException unavailable() {
        return new CuratedPackageException(422, UNAVAILABLE, "Curated package is not on sale", null);
    }

    public int getStatus() { return status; }
    public String getCode() { return code; }
    public String getField() { return field; }
}
