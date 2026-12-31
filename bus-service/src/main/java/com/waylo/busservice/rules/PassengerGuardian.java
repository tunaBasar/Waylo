package com.waylo.busservice.rules;

import com.waylo.busservice.dto.BusDtos.PassengerItem;
import com.waylo.busservice.exception.BusinessRuleException;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * DECISIONS-3112 section 3.1 for one bus hold: every passenger gives a birth date, a passenger under 18 on the departure
 * day also a guardian (name and phone). An adult of the same hold can be chosen as the guardian by seat, then only the
 * phone is asked. Messages carry the passenger number and seat, never the values (personal data).
 */
public final class PassengerGuardian {

    private PassengerGuardian() { }

    /** Guardian of one passenger, both null for an adult. */
    public record Guardian(String name, String phone) {
        public static final Guardian NONE = new Guardian(null, null);
    }

    /** 422 INVALID_BIRTH_DATE (missing or impossible), 422 GUARDIAN_REQUIRED. Returns the guardians in order. */
    public static List<Guardian> validateAll(List<PassengerItem> passengers, LocalDate departureDay) {
        Map<Integer, PassengerItem> bySeat = new HashMap<>();
        for (int i = 0; i < passengers.size(); i++) {
            PassengerItem p = passengers.get(i);
            if (GuardianRule.impossible(p.birthDate(), departureDay)) {
                throw new BusinessRuleException("INVALID_BIRTH_DATE", who(i, p) + "a possible birth date is required");
            }
            bySeat.put(p.seatNo(), p);
        }
        List<Guardian> out = new ArrayList<>();
        for (int i = 0; i < passengers.size(); i++) {
            PassengerItem p = passengers.get(i);
            if (!GuardianRule.needsGuardian(p.birthDate(), departureDay)) {
                out.add(Guardian.NONE);
                continue;
            }
            String name;
            if (p.guardianSeatNo() != null) {
                PassengerItem g = bySeat.get(p.guardianSeatNo());
                if (g == null || g == p || GuardianRule.needsGuardian(g.birthDate(), departureDay)) {
                    throw new BusinessRuleException("GUARDIAN_REQUIRED",
                            who(i, p) + "the chosen guardian must be an adult passenger of this booking");
                }
                name = g.name().trim();
            } else {
                name = p.guardianName() == null ? "" : p.guardianName().trim();
                if (name.length() < 2 || name.length() > 150) {
                    throw new BusinessRuleException("GUARDIAN_REQUIRED", who(i, p) + "a guardian name is required");
                }
            }
            String phone = p.guardianPhone() == null ? "" : p.guardianPhone().trim();
            if (!PassengerContact.validPhone(phone)) {
                throw new BusinessRuleException("GUARDIAN_REQUIRED", who(i, p) + "a valid guardian phone is required");
            }
            out.add(new Guardian(name, phone));
        }
        return out;
    }

    private static String who(int index, PassengerItem p) {
        return "Passenger " + (index + 1) + " (seat " + p.seatNo() + "): ";
    }
}
