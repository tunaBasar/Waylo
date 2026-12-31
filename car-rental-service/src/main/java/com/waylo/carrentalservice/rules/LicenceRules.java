package com.waylo.carrentalservice.rules;

import com.waylo.carrentalservice.domain.DriverLicence;
import com.waylo.carrentalservice.domain.LicenceStatus;
import com.waylo.carrentalservice.domain.Rental;
import com.waylo.carrentalservice.exception.ApiException;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.util.Set;

/** Driving licence validation at upload and the licence gate of a car hold (DRIVER-LICENCE-CONTRACT.md). */
public final class LicenceRules {

    public static final Set<String> CLASSES = Set.of("B", "BE");
    /** DECISIONS-3112 2.5: a foreign licence may be sent as "Diğer"; the reviewer chooses B or BE when approving. */
    public static final String OTHER = "OTHER";
    public static final String TR = "TR";
    /** A pending licence may order only while the pickup is more than this far away (DECISIONS-3112 2.1). */
    public static final java.time.Duration PENDING_LEAD = java.time.Duration.ofHours(24);

    private LicenceRules() { }

    public static int fullYears(LocalDate from, LocalDate to) {
        return Period.between(from, to).getYears();
    }

    /** Upload validation of a Turkish licence. */
    public static void validateUpload(String fullName, String licenceClass, LocalDate birthDate, LocalDate issueDate,
                                      LocalDate expiryDate, LocalDate today) {
        validateUpload(TR, fullName, licenceClass, birthDate, issueDate, expiryDate, today);
    }

    /** Normalised ISO country (two letters, upper case); blank is TR. 400 INVALID_LICENCE for anything else. */
    public static String country(String raw) {
        if (raw == null || raw.isBlank()) return TR;
        String c = raw.trim().toUpperCase(java.util.Locale.ROOT);
        if (!c.matches("[A-Z]{2}")) throw invalid("country must be a two letter ISO code");
        return c;
    }

    /**
     * Upload validation, 400 INVALID_LICENCE with a field message. A foreign licence (DECISIONS-3112 2.5) may have class
     * OTHER and has no "issued after the 18th birthday" rule; the driver must still be 18 at upload.
     */
    public static void validateUpload(String country, String fullName, String licenceClass, LocalDate birthDate,
                                      LocalDate issueDate, LocalDate expiryDate, LocalDate today) {
        boolean foreign = !TR.equals(country);
        if (fullName == null || fullName.isBlank() || fullName.trim().length() > 200) {
            throw invalid("fullName is required (max 200 characters)");
        }
        if (licenceClass == null || !(CLASSES.contains(licenceClass) || (foreign && OTHER.equals(licenceClass)))) {
            throw invalid(foreign ? "licenceClass must be B, BE or OTHER" : "licenceClass must be B or BE");
        }
        if (birthDate == null || issueDate == null || expiryDate == null) {
            throw invalid("birthDate, issueDate and expiryDate are required");
        }
        if (fullYears(birthDate, today) < 18) {
            throw invalid("birthDate: the driver must be at least 18 years old");
        }
        if (!foreign && issueDate.isBefore(birthDate.plusYears(18))) {
            throw invalid("issueDate must be on or after the 18th birthday");
        }
        if (issueDate.isAfter(today)) {
            throw invalid("issueDate must not be in the future");
        }
        if (!expiryDate.isAfter(today) || !expiryDate.isAfter(issueDate)) {
            throw invalid("expiryDate must be after today and after issueDate");
        }
    }

    /**
     * Hold gate of DECISIONS-3112 2.1. Returns true when the rental is ordered on a PENDING licence: allowed only while
     * the pickup is more than 24 hours away, and the data checks then run on the uploaded data (class OTHER of a foreign
     * licence passes, the reviewer chooses it). An APPROVED licence goes through {@link #checkForRental} unchanged.
     */
    public static boolean checkForHold(DriverLicence licence, int minLicenseYears, int minDriverAge,
                                       LocalDate pickupDate, LocalDate returnDate, Instant pickupAt, Instant now) {
        if (licence == null || licence.status != LicenceStatus.PENDING) {
            checkForRental(licence, minLicenseYears, minDriverAge, pickupDate, returnDate);
            return false;
        }
        if (!now.isBefore(pickupAt.minus(PENDING_LEAD))) {
            throw new BusinessRuleException("DRIVER_LICENCE_PENDING",
                    "Araç alışına 24 saatten az kaldı. Ehliyetiniz onaylanmadan bu araç ayrılamaz.");
        }
        checkData(licence, true, minLicenseYears, minDriverAge, pickupDate, returnDate);
        return true;
    }

    /**
     * Seam for the pickup scan (DECISIONS-3112 2.3, lane arac-iade connects it): a rental still waiting for its licence
     * approval, or cancelled because of it, cannot be handed over. 422 DRIVER_LICENCE_NOT_APPROVED.
     */
    public static void checkForPickup(Rental rental) {
        if (rental.licencePending || rental.cancelReason != null && rental.cancelReason.startsWith("LICENCE_")) {
            throw new BusinessRuleException("DRIVER_LICENCE_NOT_APPROVED",
                    "The driving licence of this rental is not approved, the car cannot be handed over");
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
        checkData(licence, false, minLicenseYears, minDriverAge, pickupDate, returnDate);
    }

    /** Expiry, class, licence years and age, in the contract order. */
    public static void checkData(DriverLicence licence, boolean classMayBeOther, int minLicenseYears, int minDriverAge,
                                 LocalDate pickupDate, LocalDate returnDate) {
        if (licence.expiryDate.isBefore(returnDate)) {
            throw new BusinessRuleException("DRIVER_LICENCE_EXPIRED", "The driving licence expires before the return date");
        }
        if (!CLASSES.contains(licence.licenceClass)
                && !(classMayBeOther && OTHER.equals(licence.licenceClass) && !TR.equals(licence.country))) {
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
