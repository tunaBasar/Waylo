package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.dto.FlightPassenger;
import com.waylo.packagebookingservice.exception.BusinessRuleException;

import java.time.LocalDate;
import java.time.Period;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Children and infants of a flight item (FLIGHT-CHILDREN-CONTRACT.md 2). Pure rules: passenger order (adults, children,
 * infants), the adult each infant sits with, no seat for infants and the birth date against the type on the travel
 * date. One-type adult parties pass unchanged (no birth date needed on INTERNAL adults, as before D115).
 */
public final class FlightParty {

    public static final String ADULT = "ADULT";
    public static final String CHILD = "CHILD";
    public static final String INFANT = "INFANT";
    static final List<String> ORDER = List.of(ADULT, CHILD, INFANT);

    public static final String INVALID_PASSENGERS_TEXT = "Yolcu sayısı veya yaşları geçersiz.";
    public static final String AGE_MISMATCH_TEXT = "Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor.";
    public static final String SEAT_NOT_FOR_INFANT_TEXT = "Kucaktaki bebek için koltuk seçilmez.";

    private FlightParty() {}

    /** The type of each passenger, null/blank = ADULT. */
    public static List<String> types(List<FlightPassenger> passengers) {
        List<String> out = new ArrayList<>();
        for (FlightPassenger p : passengers) out.add(p == null ? ADULT : p.typeOrAdult());
        return out;
    }

    /** True when any passenger is a CHILD or an INFANT. */
    public static boolean mixed(List<FlightPassenger> passengers) {
        return types(passengers).stream().anyMatch(t -> !ADULT.equals(t));
    }

    /**
     * Checks the order, the party (at least one adult, adults + children at most 9, one infant per adult) and returns
     * the adult index of every infant (null for others): the given infantOf, else the first adult without an infant.
     * Bad party or infantOf: 422 INVALID_PASSENGERS; a seatNumber on an infant: 422 SEAT_NOT_FOR_INFANT.
     */
    public static List<Integer> infantOf(List<FlightPassenger> passengers) {
        List<String> types = types(passengers);
        for (int i = 1; i < types.size(); i++) {
            if (ORDER.indexOf(types.get(i)) < ORDER.indexOf(types.get(i - 1))) throw invalid();
        }
        long adults = types.stream().filter(ADULT::equals).count();
        long children = types.stream().filter(CHILD::equals).count();
        long infants = types.stream().filter(INFANT::equals).count();
        if (adults < 1 || adults + children > 9 || infants > adults) throw invalid();
        Set<Integer> given = new HashSet<>();
        for (FlightPassenger p : passengers) {
            if (p != null && p.infant() && p.infantOf() != null) given.add(p.infantOf());
        }
        Set<Integer> taken = new HashSet<>();
        List<Integer> out = new ArrayList<>();
        for (int i = 0; i < passengers.size(); i++) {
            FlightPassenger p = passengers.get(i);
            if (!INFANT.equals(types.get(i))) {
                out.add(null);
                continue;
            }
            if (p.seatNumber() != null && !p.seatNumber().isBlank()) {
                throw new BusinessRuleException("SEAT_NOT_FOR_INFANT", SEAT_NOT_FOR_INFANT_TEXT);
            }
            Integer adult = p.infantOf();
            if (adult == null) {
                for (int k = 0; k < types.size(); k++) {
                    if (ADULT.equals(types.get(k)) && !taken.contains(k) && !given.contains(k)) {
                        adult = k;
                        break;
                    }
                }
            }
            if (adult == null || adult < 0 || adult >= types.size() || !ADULT.equals(types.get(adult))
                    || !taken.add(adult)) {
                throw invalid();
            }
            out.add(adult);
        }
        return out;
    }

    /**
     * The birth date must fit the type on the travel date (child 2-17, infant under 2, adult 12+; FLIGHT-CHILDREN-CONTRACT.md
     * 7), else 422
     * PASSENGER_AGE_MISMATCH. Children and infants need a birth date; an adult without one passes (as before D115).
     */
    public static void checkAges(List<FlightPassenger> passengers, LocalDate travelDate) {
        for (FlightPassenger p : passengers) {
            String type = p == null ? ADULT : p.typeOrAdult();
            LocalDate born = p == null ? null : p.birthDate();
            if (born == null) {
                if (ADULT.equals(type)) continue;
                throw new BusinessRuleException("PASSENGER_AGE_MISMATCH", AGE_MISMATCH_TEXT);
            }
            if (!fits(born, type, travelDate)) {
                throw new BusinessRuleException("PASSENGER_AGE_MISMATCH", AGE_MISMATCH_TEXT);
            }
        }
    }

    /** INFANT under 2, CHILD 2-17, ADULT 12+ on the travel date (12-17 fit CHILD and ADULT). */
    public static boolean fits(LocalDate birthDate, String type, LocalDate travelDate) {
        int age = Period.between(birthDate, travelDate).getYears();
        if (INFANT.equals(type)) return age >= 0 && age < 2;
        if (CHILD.equals(type)) return age >= 2 && age <= 17;
        return ADULT.equals(type) && age >= 12;
    }

    private static BusinessRuleException invalid() {
        return new BusinessRuleException("INVALID_PASSENGERS", INVALID_PASSENGERS_TEXT);
    }

    /**
     * y9-supheci-3: a child or infant of the order keeps its whole years (Istanbul today, at the sale) so that "Bu yolculuğu
     * tekrar al" searches with the same party. Only the age, never the birth date of a child; nothing for adults or bad input.
     */
    static void putChildAge(tools.jackson.databind.node.ObjectNode o, String birthDate) {
        String type = o.path("type").asString("");
        if (birthDate == null || !(CHILD.equals(type) || INFANT.equals(type))) return;
        try {
            LocalDate born = LocalDate.parse(birthDate);
            o.put("age", Period.between(born, LocalDate.now(java.time.ZoneId.of("Europe/Istanbul"))).getYears());
        } catch (java.time.format.DateTimeParseException e) {
            // no age: the search asks for it
        }
    }
}
