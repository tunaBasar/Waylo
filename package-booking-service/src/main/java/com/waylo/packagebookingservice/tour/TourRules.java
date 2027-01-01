package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.service.PassengerIdentity;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.Period;
import java.util.ArrayList;
import java.util.List;

/**
 * Pure rules of a tour party (DECISIONS-3112-CONTRACT 8.3 with the guardian rule of 3.1, written here with the same
 * behaviour as bus-service's rule): every traveller gives a birth date; under 18 on the departure day (Istanbul date)
 * also a guardian name and phone, unless an adult of the same purchase is chosen as the guardian, then only the phone.
 * 422 GUARDIAN_REQUIRED and INVALID_BIRTH_DATE carry the passenger number ("Passenger 2: ...").
 */
public final class TourRules {

    public static final int ADULT_AGE = 18;
    public static final int MAX_PARTY = 20;
    static final String PHONE = "^\\+?[0-9 ()-]{10,20}$";
    static final LocalDate EARLIEST_BIRTH = LocalDate.of(1900, 1, 1);

    /**
     * DECISIONS-3112 8.4, rule in force: Paket Tur Sözleşmeleri Yönetmeliği (RG 14.01.2015, 29236) m.14/1-d. An agency that
     * cancels because the minimum number of participants was not reached is free of further liability only when it tells the
     * customer in writing at least 20 days before the start. So the decision day is the start date minus 20 days, a minimum
     * can only be set while that day is still ahead, and after it the departure is not sold until the agency decides.
     */
    public static final int MIN_DECISION_DAYS = 20;
    /** First reminder to the agency this many days before the decision day, the second on the day itself. */
    public static final int MIN_REMINDER_DAYS_BEFORE = 3;

    /**
     * TOUR-TRUST-CONTRACT 1 (D135): a tour is sold only with the agency's valid compulsory package tour insurance (1618 sayılı
     * Kanun m.12). Tours already on sale when the rule came keep selling until this day, so agencies can upload the policy.
     */
    public static final LocalDate INSURANCE_GRACE_UNTIL = LocalDate.of(2027, 2, 1);

    /** On sale as far as the insurance goes: a valid policy, or none yet but still before the grace day. */
    public static boolean insuranceAllowsSale(boolean validPolicy, LocalDate today) {
        return validPolicy || today.isBefore(INSURANCE_GRACE_UNTIL);
    }

    private TourRules() { }

    /** The last day to decide about the minimum, null without a minimum. */
    public static LocalDate decisionDate(LocalDate startDate, Integer minPeople) {
        return minPeople == null || startDate == null ? null : startDate.minusDays(MIN_DECISION_DAYS);
    }

    /** The decision day has passed, the minimum is not reached (still OPEN) and the agency has not decided: no new bookings. */
    public static boolean waitsForMinDecision(TourDeparture d, LocalDate today) {
        LocalDate day = decisionDate(d.startDate, d.minPeople);
        return day != null && d.state == TourDeparture.State.OPEN && today.isAfter(day);
    }

    /** A traveller as sent by the client. guardianOf: 1-based number of an adult of this purchase chosen as guardian.
     * singleRoom (TOUR-TRUST-CONTRACT 3): this adult sleeps in a single room; null from older clients.
     * phone (z3, s4): the adult's own phone for the guide, optional; null from older clients. */
    public record Traveller(String firstName, String lastName, String identityType, String identityNumber,
                            String nationality, LocalDate birthDate, String guardianName, String guardianPhone,
                            Integer guardianOf, Boolean singleRoom, String phone) {
        public Traveller(String firstName, String lastName, String identityType, String identityNumber,
                         String nationality, LocalDate birthDate, String guardianName, String guardianPhone,
                         Integer guardianOf, Boolean singleRoom) {
            this(firstName, lastName, identityType, identityNumber, nationality, birthDate, guardianName, guardianPhone,
                    guardianOf, singleRoom, null);
        }
        public Traveller(String firstName, String lastName, String identityType, String identityNumber,
                         String nationality, LocalDate birthDate, String guardianName, String guardianPhone,
                         Integer guardianOf) {
            this(firstName, lastName, identityType, identityNumber, nationality, birthDate, guardianName, guardianPhone,
                    guardianOf, null);
        }
    }

    /** A checked traveller: identity normalized, age on the departure day, child price or not, guardian resolved. */
    public record Checked(String firstName, String lastName, PassengerIdentity.Identity identity, LocalDate birthDate,
                          int age, boolean child, String guardianName, String guardianPhone, boolean singleRoom, String phone) {
        public Checked(String firstName, String lastName, PassengerIdentity.Identity identity, LocalDate birthDate,
                       int age, boolean child, String guardianName, String guardianPhone, boolean singleRoom) {
            this(firstName, lastName, identity, birthDate, age, child, guardianName, guardianPhone, singleRoom, null);
        }
        public Checked(String firstName, String lastName, PassengerIdentity.Identity identity, LocalDate birthDate,
                       int age, boolean child, String guardianName, String guardianPhone) {
            this(firstName, lastName, identity, birthDate, age, child, guardianName, guardianPhone, false);
        }

        public String name() { return firstName + " " + lastName; }
    }

    public record Price(BigDecimal adult, BigDecimal child, Integer childMaxAge, BigDecimal singleSupplement) { }

    public record Party(List<Checked> travellers, int adults, int children, int singleRooms, BigDecimal total) { }

    public static int ageOn(LocalDate birth, LocalDate day) {
        return Period.between(birth, day).getYears();
    }

    /** Checks the whole party against the departure day, the tour's age limits and prices; computes the total. */
    public static Party check(List<Traveller> list, LocalDate departureDay, LocalDate today, Short minAge, Short maxAge,
                              Price price, int singleRooms) {
        if (list == null || list.isEmpty()) throw new TourException(422, "TOUR_PARTY_INVALID", "At least one traveller is required");
        if (list.size() > MAX_PARTY) throw new TourException(422, "TOUR_PARTY_INVALID", "At most " + MAX_PARTY + " travellers per purchase");
        int[] ages = new int[list.size()];
        for (int i = 0; i < list.size(); i++) {
            Traveller t = list.get(i);
            String who = "Passenger " + (i + 1) + ": ";
            if (t == null || blank(t.firstName()) || blank(t.lastName())) {
                throw new TourException(422, "TOUR_PARTY_INVALID", who + "first and last name are required");
            }
            LocalDate b = t.birthDate();
            if (b == null || b.isBefore(EARLIEST_BIRTH) || b.isAfter(today) || b.isAfter(departureDay)) {
                throw new TourException(422, "INVALID_BIRTH_DATE", who + "the birth date is missing or impossible");
            }
            ages[i] = ageOn(b, departureDay);
            if ((minAge != null && ages[i] < minAge) || (maxAge != null && ages[i] > maxAge)) {
                throw new TourException(422, "AGE_NOT_ALLOWED", who + "the age is outside the tour's age limits");
            }
        }
        List<Checked> out = new ArrayList<>();
        java.util.Set<String> identities = new java.util.HashSet<>();
        int adults = 0;
        int children = 0;
        BigDecimal total = BigDecimal.ZERO;
        boolean childPrice = price.child() != null && price.childMaxAge() != null;
        for (int i = 0; i < list.size(); i++) {
            Traveller t = list.get(i);
            String who = "Passenger " + (i + 1) + ": ";
            PassengerIdentity.Identity id = PassengerIdentity.normalize(who, t.identityType(), t.identityNumber(), t.nationality());
            if (!identities.add(id.type() + ":" + id.number())) {
                throw new com.waylo.packagebookingservice.exception.InvalidIdentityException("DUPLICATE_IDENTITY",
                        who + "the same identity number appears twice in this booking");
            }
            String gName = null;
            String gPhone = null;
            if (ages[i] < ADULT_AGE) {
                gPhone = t.guardianPhone() == null ? "" : t.guardianPhone().trim();
                if (t.guardianOf() != null) {
                    int g = t.guardianOf() - 1;
                    if (g < 0 || g >= list.size() || g == i || ages[g] < ADULT_AGE) {
                        throw new TourException(422, "GUARDIAN_REQUIRED", who + "the chosen guardian must be an adult of this purchase");
                    }
                    gName = list.get(g).firstName().trim() + " " + list.get(g).lastName().trim();
                } else {
                    gName = t.guardianName() == null ? "" : t.guardianName().trim();
                    if (gName.length() < 2 || gName.length() > 150) {
                        throw new TourException(422, "GUARDIAN_REQUIRED", who + "a traveller under 18 needs a guardian name and phone");
                    }
                }
                if (!gPhone.matches(PHONE)) {
                    throw new TourException(422, "GUARDIAN_REQUIRED", who + "a traveller under 18 needs a guardian phone");
                }
            }
            String phone = null;
            if (ages[i] >= ADULT_AGE && !blank(t.phone())) {
                phone = t.phone().trim();
                if (!phone.matches(PHONE)) throw new TourException(422, "INVALID_PHONE", who + "the phone number is not valid");
            }
            boolean child = childPrice && ages[i] <= price.childMaxAge();
            if (child) children++; else adults++;
            total = total.add(child ? price.child() : price.adult());
            out.add(new Checked(t.firstName().trim(), t.lastName().trim(), id, t.birthDate(), ages[i], child, gName, gPhone,
                    Boolean.TRUE.equals(t.singleRoom()), phone));
        }
        if (singleRooms < 0 || singleRooms > adults) {
            throw new TourException(422, "TOUR_PARTY_INVALID", "Single rooms must be between 0 and the number of adults");
        }
        long named = out.stream().filter(Checked::singleRoom).count();
        if (named > 0 && (named != singleRooms || out.stream().anyMatch(c -> c.singleRoom() && c.age() < ADULT_AGE))) {
            // TOUR-TRUST-CONTRACT 3: the names in single rooms must match their number, adults only
            throw new TourException(422, "TOUR_PARTY_INVALID", "Mark as many adults for a single room as single rooms are booked");
        }
        if (singleRooms > 0) {
            if (price.singleSupplement() == null) {
                throw new TourException(422, "SINGLE_ROOM_NOT_OFFERED", "This tour offers no single room");
            }
            total = total.add(price.singleSupplement().multiply(BigDecimal.valueOf(singleRooms)));
        }
        return new Party(out, adults, children, singleRooms, total.setScale(2, RoundingMode.HALF_EVEN));
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }
}
