package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.PassengerTypes;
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
        return validate(c.passengerFirstName(), c.passengerLastName(), null, c.passengerGender(),
                c.passengerBirthDate(), c.passengerEmail(), c.passengerPhone(), c.passportNumber(),
                c.passportCountry(), c.passportExpiry(), departureDate, passportRequired, "passenger");
    }

    /**
     * One passenger of the D112 list (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3). The lead (index 0) needs e-mail and
     * phone; the others take the lead's (Duffel gets the lead's e-mail and phone for everyone).
     */
    public static Validated validate(com.waylo.flightseatinventoryservice.supplier.SupplierDtos.PassengerInput p,
                                     Validated lead, LocalDate departureDate, boolean passportRequired, int index) {
        return validate(p, lead, departureDate, passportRequired, index, PassengerTypes.ADULT, departureDate);
    }

    /**
     * FLIGHT-CHILDREN-CONTRACT.md 2: the birth date must fit the type on {@code ageDate} (the last flight's departure,
     * Duffel's rule): child 2-17 (section 7), infant under 2, adult 12+, else 422 PASSENGER_AGE_MISMATCH. Adults keep the 18+ rule
     * of Duffel's type adult (PASSENGER_AGE_UNSUPPORTED); children and infants are booked by age.
     */
    public static Validated validate(com.waylo.flightseatinventoryservice.supplier.SupplierDtos.PassengerInput p,
                                     Validated lead, LocalDate departureDate, boolean passportRequired, int index,
                                     String type, LocalDate ageDate) {
        if (p == null) throw new BusinessRuleException("PASSENGER_DATA_REQUIRED", "passengers[" + index + "] is required");
        String email = lead == null || (p.email() != null && !p.email().isBlank()) ? p.email() : lead.email();
        String phone = lead == null || (p.phone() != null && !p.phone().isBlank()) ? p.phone() : lead.phone();
        require(p.birthDate(), "passengers[" + index + "].BirthDate");
        requireAgeFits(p.birthDate(), type, ageDate);
        return validate(p.firstName(), p.lastName(), p.title(), p.gender(), p.birthDate(), email, phone,
                p.passportNumber(), p.passportCountry(), p.passportExpiry(), departureDate, passportRequired,
                "passengers[" + index + "].", PassengerTypes.ADULT.equals(type));
    }

    /** 422 PASSENGER_AGE_UNSUPPORTED text: a Duffel adult must be 18+ (FLIGHT-CHILDREN-CONTRACT.md 7). */
    public static final String AGE_UNSUPPORTED_TEXT = "Bu uçuşta 18 yaşından küçük yolcuları çocuk olarak ekleyin.";

    /** 422 PASSENGER_AGE_MISMATCH when the birth date does not fit the type on the travel date. */
    public static void requireAgeFits(LocalDate birthDate, String type, LocalDate travelDate) {
        if (!PassengerTypes.fits(birthDate, type, travelDate)) {
            throw new BusinessRuleException("PASSENGER_AGE_MISMATCH", PassengerTypes.AGE_MISMATCH_TEXT);
        }
    }

    private static Validated validate(String firstName, String lastName, String title, String genderIn,
                                      LocalDate birthDate, String emailIn, String phoneIn, String passportNumberIn,
                                      String passportCountryIn, LocalDate passportExpiryIn, LocalDate departureDate,
                                      boolean passportRequired, String prefix) {
        return validate(firstName, lastName, title, genderIn, birthDate, emailIn, phoneIn, passportNumberIn,
                passportCountryIn, passportExpiryIn, departureDate, passportRequired, prefix, true);
    }

    private static Validated validate(String firstName, String lastName, String title, String genderIn,
                                      LocalDate birthDate, String emailIn, String phoneIn, String passportNumberIn,
                                      String passportCountryIn, LocalDate passportExpiryIn, LocalDate departureDate,
                                      boolean passportRequired, String prefix, boolean adult) {
        String f = "passenger".equals(prefix) ? "passenger" : prefix;
        require(genderIn, f + "Gender");
        require(birthDate, f + "BirthDate");
        require(emailIn, f + "Email");
        require(phoneIn, f + "Phone");
        if (passportRequired) {
            require(passportNumberIn, "passenger".equals(prefix) ? "passportNumber" : prefix + "passportNumber");
            require(passportCountryIn, "passenger".equals(prefix) ? "passportCountry" : prefix + "passportCountry");
            require(passportExpiryIn, "passenger".equals(prefix) ? "passportExpiry" : prefix + "passportExpiry");
        }
        if (adult && birthDate.plusYears(18).isAfter(departureDate)) {
            throw new BusinessRuleException("PASSENGER_AGE_UNSUPPORTED",
                    AGE_UNSUPPORTED_TEXT);
        }
        String gender = genderIn.trim().toUpperCase(Locale.ROOT);
        if (!gender.equals("MALE") && !gender.equals("FEMALE")) {
            throw invalid("Unvan Bay ya da Bayan olmalıdır.");
        }
        String email = emailIn.trim();
        if (!EMAIL.matcher(email).matches()) throw invalid("E-posta adresi geçerli değil.");
        String phone = phoneIn.replace(" ", "");
        if (!E164.matcher(phone).matches()) {
            throw invalid("Telefon numarası uluslararası biçimde olmalıdır, örneğin +905321234567.");
        }
        String given = transliterate(firstName);
        String family = transliterate(lastName);
        if (!LATIN_NAME.matcher(given).matches() || !LATIN_NAME.matcher(family).matches()) {
            throw invalid("Ad ve soyad yalnız harflerden oluşmalıdır.");
        }
        String passportNumber = null;
        String passportCountry = null;
        LocalDate passportExpiry = null;
        if (passportRequired) {
            passportNumber = passportNumberIn.trim().toUpperCase(Locale.ROOT);
            passportCountry = passportCountryIn.trim().toUpperCase(Locale.ROOT);
            passportExpiry = passportExpiryIn;
            if (!PASSPORT.matcher(passportNumber).matches()) throw invalid("Pasaport numarası geçerli değil.");
            if (!COUNTRY.matcher(passportCountry).matches()) throw invalid("Pasaportu veren ülke geçerli değil.");
            if (passportExpiry.isBefore(departureDate)) {
                throw invalid("Pasaportunuz uçuş günü geçerli olmalıdır.");
            }
        }
        boolean male = gender.equals("MALE");
        String duffelTitle = male ? "mr" : "ms";
        if (title != null && !title.isBlank()) {
            String t = title.trim().toLowerCase(Locale.ROOT);
            if (t.equals("mr") || t.equals("mrs") || t.equals("ms")) duffelTitle = t;
        }
        return new Validated(given, family, duffelTitle, male ? "m" : "f", birthDate, email,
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
