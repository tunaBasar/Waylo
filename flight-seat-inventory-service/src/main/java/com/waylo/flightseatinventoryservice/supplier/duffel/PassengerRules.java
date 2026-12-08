package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.HoldCommand;

import java.time.LocalDate;
import java.util.Locale;
import java.util.regex.Pattern;

/** Passenger rules of DUFFEL offers (DUFFEL-ADAPTER-CONTRACT.md 5). */
public final class PassengerRules {

    private static final Pattern E164 = Pattern.compile("^\\+[1-9][0-9]{6,14}$");
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    private static final Pattern COUNTRY = Pattern.compile("^[A-Z]{2}$");
    private static final Pattern PASSPORT = Pattern.compile("^[A-Z0-9]{5,20}$");
    private static final Pattern LATIN_NAME = Pattern.compile("^[A-Z][A-Z '\\-]*$");

    /** Validated passenger in the form Duffel needs. */
    public record Validated(String givenName, String familyName, String title, String gender, LocalDate bornOn,
                            String email, String phone, String passportNumber, String passportCountry,
                            LocalDate passportExpiry) {}

    private PassengerRules() {}

    public static Validated validate(HoldCommand c, LocalDate departureDate, boolean passportRequired) {
        require(c.passengerGender(), "passengerGender");
        require(c.passengerBirthDate(), "passengerBirthDate");
        require(c.passengerEmail(), "passengerEmail");
        require(c.passengerPhone(), "passengerPhone");
        if (passportRequired) {
            require(c.passportNumber(), "passportNumber");
            require(c.passportCountry(), "passportCountry");
            require(c.passportExpiry(), "passportExpiry");
        }
        if (c.passengerBirthDate().plusYears(18).isAfter(departureDate)) {
            throw new BusinessRuleException("PASSENGER_AGE_UNSUPPORTED",
                    "Şimdilik yalnız 18 yaş ve üstü yetişkin yolcu için bilet alınabilir.");
        }
        String gender = c.passengerGender().trim().toUpperCase(Locale.ROOT);
        if (!gender.equals("MALE") && !gender.equals("FEMALE")) {
            throw invalid("Unvan Bay ya da Bayan olmalıdır.");
        }
        String email = c.passengerEmail().trim();
        if (!EMAIL.matcher(email).matches()) throw invalid("E-posta adresi geçerli değil.");
        String phone = c.passengerPhone().replace(" ", "");
        if (!E164.matcher(phone).matches()) {
            throw invalid("Telefon numarası uluslararası biçimde olmalıdır, örneğin +905321234567.");
        }
        String given = transliterate(c.passengerFirstName());
        String family = transliterate(c.passengerLastName());
        if (!LATIN_NAME.matcher(given).matches() || !LATIN_NAME.matcher(family).matches()) {
            throw invalid("Ad ve soyad yalnız harflerden oluşmalıdır.");
        }
        String passportNumber = null;
        String passportCountry = null;
        LocalDate passportExpiry = null;
        if (passportRequired) {
            passportNumber = c.passportNumber().trim().toUpperCase(Locale.ROOT);
            passportCountry = c.passportCountry().trim().toUpperCase(Locale.ROOT);
            passportExpiry = c.passportExpiry();
            if (!PASSPORT.matcher(passportNumber).matches()) throw invalid("Pasaport numarası geçerli değil.");
            if (!COUNTRY.matcher(passportCountry).matches()) throw invalid("Pasaportu veren ülke geçerli değil.");
            if (passportExpiry.isBefore(departureDate)) {
                throw invalid("Pasaportunuz uçuş günü geçerli olmalıdır.");
            }
        }
        boolean male = gender.equals("MALE");
        return new Validated(given, family, male ? "mr" : "ms", male ? "m" : "f", c.passengerBirthDate(), email,
                phone, passportNumber, passportCountry, passportExpiry);
    }

    /** Latin capitals without Turkish letters: ç c, ğ g, ı i, İ I, ö o, ş s, ü u (then upper case). */
    public static String transliterate(String name) {
        if (name == null) return "";
        StringBuilder sb = new StringBuilder(name.length());
        for (char ch : name.trim().replaceAll("\\s+", " ").toCharArray()) {
            sb.append(switch (ch) {
                case 'ç', 'Ç' -> 'C';
                case 'ğ', 'Ğ' -> 'G';
                case 'ı', 'i', 'İ', 'I' -> 'I';
                case 'ö', 'Ö' -> 'O';
                case 'ş', 'Ş' -> 'S';
                case 'ü', 'Ü' -> 'U';
                default -> Character.toUpperCase(ch);
            });
        }
        return sb.toString().toUpperCase(Locale.ROOT);
    }

    private static void require(Object value, String field) {
        if (value == null || (value instanceof String s && s.isBlank())) {
            throw new BusinessRuleException("PASSENGER_DATA_REQUIRED", field + " is required for this offer");
        }
    }

    private static BusinessRuleException invalid(String message) {
        return new BusinessRuleException("PASSENGER_DATA_INVALID", message);
    }
}
