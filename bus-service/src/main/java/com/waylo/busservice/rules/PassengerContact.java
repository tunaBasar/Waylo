package com.waylo.busservice.rules;

import com.waylo.busservice.exception.BusinessRuleException;

/**
 * Booking-level passenger data of BUS-COMPLIANCE-CONTRACT.md section 3: contact person (phone, e-mail) and the KVKK
 * consent. Pure, messages never carry the values.
 */
public final class PassengerContact {

    private PassengerContact() { }

    public record Contact(String phone, String email) { }

    /** Throws 422 KVKK_CONSENT_REQUIRED without consent, 422 INVALID_CONTACT for a missing or malformed contact. */
    public static Contact validate(String phone, String email, Boolean kvkkConsent) {
        if (!Boolean.TRUE.equals(kvkkConsent)) {
            throw new BusinessRuleException("KVKK_CONSENT_REQUIRED", "Passenger data consent (KVKK) is required");
        }
        String p = phone == null ? "" : phone.trim();
        if (!validPhone(p)) {
            throw new BusinessRuleException("INVALID_CONTACT", "A valid contact phone is required");
        }
        String e = email == null ? "" : email.trim();
        if (e.length() > 200 || !e.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")) {
            throw new BusinessRuleException("INVALID_CONTACT", "A valid contact e-mail is required");
        }
        return new Contact(p, e);
    }

    /** 7 to 15 digits, with optional spaces, brackets, plus and dashes. Also used for the guardian phone (3.1). */
    public static boolean validPhone(String phone) {
        String p = phone == null ? "" : phone.trim();
        String digits = p.replaceAll("[\\s()+-]", "");
        return p.matches("[0-9+()\\s-]{7,30}") && digits.length() >= 7 && digits.length() <= 15 && digits.matches("[0-9]+");
    }
}
