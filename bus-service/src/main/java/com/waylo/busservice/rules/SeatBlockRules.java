package com.waylo.busservice.rules;

import com.waylo.busservice.domain.SeatLayout;

import java.util.Optional;
import java.util.Set;

/**
 * DECISIONS-3112 3.2, pure: when the company marks a seat as sold by itself, the gender is required only when the seat
 * next to it is still free on that segment (a later customer must see who sits there). A neighbour that is taken on
 * the segment, or marked in the same request, makes the gender optional. A seat without a neighbour never needs it.
 */
public final class SeatBlockRules {

    private SeatBlockRules() { }

    /** occupied: seats taken on the segment (tickets and active blocks); requested: all seats of this request. */
    public static boolean genderRequired(SeatLayout layout, int seatNo, Set<Integer> occupied, Set<Integer> requested) {
        Optional<Integer> n = layout.neighbor(seatNo);
        return n.isPresent() && !occupied.contains(n.get()) && !requested.contains(n.get());
    }
}
