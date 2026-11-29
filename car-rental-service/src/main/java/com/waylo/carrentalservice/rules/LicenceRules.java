package com.waylo.carrentalservice.rules;

import com.waylo.carrentalservice.domain.DriverLicence;
import com.waylo.carrentalservice.domain.LicenceStatus;
import com.waylo.carrentalservice.exception.ApiException;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import org.springframework.http.HttpStatus;

import java.time.LocalDate;
import java.time.Period;
import java.util.Set;

/** Driving licence validation at upload and the licence gate of a car hold (DRIVER-LICENCE-CONTRACT.md). */
public final class LicenceRules {

    public static final Set<String> CLASSES = Set.of("B", "BE");

    private LicenceRules() { }

    public static int fullYears(LocalDate from, LocalDate to) {
        return Period.between(from, to).getYears();
    }

    /** Upload validation, 400 INVALID_LICENCE with a field message. */
    public static void validateUpload(String fullName, String licenceClass, LocalDate birthDate, LocalDate issueDate,
                                      LocalDate expiryDate, LocalDate today) {
        if (fullName == null || fullName.isBlank() || fullName.trim().length() > 200) {
            throw invalid("fullName is required (max 200 characters)");
        }
        if (licenceClass == null || !CLASSES.contains(licenceClass)) {
            throw invalid("licenceClass must be B or BE");
        }
        if (birthDate == null || issueDate == null || expiryDate == null) {
            throw invalid("birthDate, issueDate and expiryDate are required");
        }
        if (fullYears(birthDate, today) < 18) {
            throw invalid("birthDate: the driver must be at least 18 years old");
        }
        if (issueDate.isBefore(birthDate.plusYears(18))) {
            throw invalid("issueDate must be on or after the 18th birthday");
        }
        if (issueDate.isAfter(today)) {
            throw invalid("issueDate must not be in the future");
        }
        if (!expiryDate.isAfter(today) || !expiryDate.isAfter(issueDate)) {
            throw invalid("expiryDate must be after today and after issueDate");
        }
    }

    /** Hold gate: codes and order are part of the contract. {@code licence} may be null. */
    public static void checkForRental(DriverLicence licence, int minLicenseYears, int minDriverAge,
                                      LocalDate pickupDate, LocalDate returnDate) {
        if (licence == null) {
            throw new BusinessRuleException("DRIVER_LICENCE_REQUIRED", "An approved driving licence is required");
        }
        if (licence.status == LicenceStatus.PENDING) {
            throw new BusinessRuleException("DRIVER_LICENCE_PENDING", "The driving licence is waiting for approval");
        }
        if (licence.status == LicenceStatus.REJECTED) {
            throw new BusinessRuleException("DRIVER_LICENCE_REJECTED",
                    "The driving licence was rejected: " + licence.rejectReason);
        }
        if (licence.expiryDate.isBefore(returnDate)) {
            throw new BusinessRuleException("DRIVER_LICENCE_EXPIRED", "The driving licence expires before the return date");
        }
        if (!CLASSES.contains(licence.licenceClass)) {
            throw new BusinessRuleException("DRIVER_LICENCE_CLASS", "A class B driving licence is required");
        }
        if (fullYears(licence.issueDate, pickupDate) < minLicenseYears) {
            throw new BusinessRuleException("DRIVER_LICENCE_TOO_NEW",
                    "The driving licence must be at least " + minLicenseYears + " years old");
        }
        if (fullYears(licence.birthDate, pickupDate) < minDriverAge) {
            throw new BusinessRuleException("DRIVER_TOO_YOUNG", "Minimum driver age is " + minDriverAge);
        }
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_LICENCE", message);
    }
}
