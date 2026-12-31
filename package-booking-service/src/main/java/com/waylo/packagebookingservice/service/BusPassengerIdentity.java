package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.BusHoldClient;
import com.waylo.packagebookingservice.dto.BusOrderCreateRequest;
import com.waylo.packagebookingservice.exception.InvalidIdentityException;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Early validation of bus passenger identities (same rules and codes as bus-service, U-ETDS), rules in
 * {@link PassengerIdentity}. Messages carry index and seat, never the value.
 */
public final class BusPassengerIdentity {

    private BusPassengerIdentity() { }

    /** Validates, normalizes and maps the passengers for the bus hold call. */
    public static List<BusHoldClient.Passenger> toHoldPassengers(List<BusOrderCreateRequest.Passenger> passengers) {
        List<BusHoldClient.Passenger> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < passengers.size(); i++) {
            BusOrderCreateRequest.Passenger p = passengers.get(i);
            String who = "Passenger " + (i + 1) + " (seat " + p.seatNo() + "): ";
            PassengerIdentity.Identity id = PassengerIdentity.normalize(who, p.identityType(), p.identityNumber(), p.nationality());
            if (!seen.add(id.type() + ":" + id.number())) {
                throw new InvalidIdentityException("DUPLICATE_IDENTITY",
                        who + "the same identity appears twice in this booking");
            }
            out.add(new BusHoldClient.Passenger(p.seatNo(), p.name().trim(), p.gender(), id.type(), id.number(), id.nationality(),
                    Boolean.TRUE.equals(p.disabled()), p.birthDate(), p.guardianName(), p.guardianPhone(), p.guardianSeatNo()));
        }
        return out;
    }

    public static boolean validTckn(String s) {
        return PassengerIdentity.validTckn(s);
    }
}
