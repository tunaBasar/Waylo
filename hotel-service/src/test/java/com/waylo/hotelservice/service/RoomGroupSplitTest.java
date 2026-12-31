package com.waylo.hotelservice.service;

import com.waylo.hotelservice.domain.DailyRate;
import com.waylo.hotelservice.dto.RoomGuestsResponse;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** PERSONA-FIXES 13.1: the even split is exact, checked against every possible split for small numbers. */
class RoomGroupSplitTest {

    private static List<RoomGuestsResponse> g(int... pairs) {
        List<RoomGuestsResponse> out = new ArrayList<>();
        for (int i = 0; i < pairs.length; i += 2) {
            out.add(new RoomGuestsResponse(pairs[i], pairs[i + 1]));
        }
        return out;
    }

    /** Brute force: does ANY assignment of adults (each room at least one) and children to the rooms fit? */
    private static boolean bruteForceFits(int rooms, int adults, int children, int maxA, int maxC, int maxO) {
        return place(0, rooms, adults, children, maxA, maxC, maxO);
    }

    private static boolean place(int room, int rooms, int adultsLeft, int childrenLeft, int maxA, int maxC, int maxO) {
        if (room == rooms) {
            return adultsLeft == 0 && childrenLeft == 0;
        }
        int roomsAfter = rooms - room - 1;
        for (int a = 1; a <= Math.min(maxA, adultsLeft - roomsAfter); a++) {
            for (int c = 0; c <= Math.min(maxC, childrenLeft); c++) {
                if (a + c > maxO) {
                    continue;
                }
                if (place(room + 1, rooms, adultsLeft - a, childrenLeft - c, maxA, maxC, maxO)) {
                    return true;
                }
            }
        }
        return false;
    }

    @Test
    void evenSplitFitsExactlyWhenSomeSplitFits_allSmallNumbers() {
        int checked = 0;
        for (int rooms = 1; rooms <= 4; rooms++) {
            for (int adults = rooms; adults <= 8; adults++) {
                for (int children = 0; children <= 5; children++) {
                    for (int maxA = 1; maxA <= 4; maxA++) {
                        for (int maxC = 0; maxC <= 3; maxC++) {
                            for (int maxO = 1; maxO <= 6; maxO++) {
                                List<RoomGuestsResponse> split = RoomGroupSplit.split(rooms, adults, children, maxA, maxC, maxO);
                                String ctx = "rooms=" + rooms + " adults=" + adults + " children=" + children
                                        + " max=" + maxA + "/" + maxC + "/" + maxO;
                                assertThat(split != null).as(ctx).isEqualTo(bruteForceFits(rooms, adults, children, maxA, maxC, maxO));
                                if (split != null) {
                                    assertThat(split).as(ctx).hasSize(rooms);
                                    assertThat(split.stream().mapToInt(RoomGuestsResponse::adults).sum()).as(ctx).isEqualTo(adults);
                                    assertThat(split.stream().mapToInt(RoomGuestsResponse::children).sum()).as(ctx).isEqualTo(children);
                                    for (RoomGuestsResponse r : split) {
                                        assertThat(r.adults()).as(ctx).isBetween(1, maxA);
                                        assertThat(r.children()).as(ctx).isBetween(0, maxC);
                                        assertThat(r.adults() + r.children()).as(ctx).isLessThanOrEqualTo(maxO);
                                    }
                                }
                                // the closed form of the contract note gives the same answer
                                boolean closed = (adults + rooms - 1) / rooms <= maxA;
                                int cap = 0;
                                for (int i = 0; i < rooms; i++) {
                                    int a = adults / rooms + (i < adults % rooms ? 1 : 0);
                                    closed &= a <= maxO;
                                    cap += Math.max(0, Math.min(maxC, maxO - a));
                                }
                                closed &= cap >= children;
                                assertThat(split != null).as(ctx).isEqualTo(closed);
                                checked++;
                            }
                        }
                    }
                }
            }
        }
        assertThat(checked).isGreaterThan(10_000);
    }

    @Test
    void oneRoomIsExactlyTheOldCheck() {
        for (int adults = 1; adults <= 8; adults++) {
            for (int children = 0; children <= 5; children++) {
                for (int maxA = 1; maxA <= 5; maxA++) {
                    for (int maxC = 0; maxC <= 4; maxC++) {
                        for (int maxO = 1; maxO <= 7; maxO++) {
                            boolean old = adults <= maxA && adults + children <= maxO && children <= maxC;
                            List<RoomGuestsResponse> split = RoomGroupSplit.split(1, adults, children, maxA, maxC, maxO);
                            assertThat(split != null).isEqualTo(old);
                            if (old) {
                                assertThat(split).containsExactly(new RoomGuestsResponse(adults, children));
                            }
                        }
                    }
                }
            }
        }
    }

    @Test
    void adultsGoEvenlyWithTheFirstRoomsTakingOneMore() {
        assertThat(RoomGroupSplit.split(2, 5, 0, 4, 2, 4)).containsExactlyElementsOf(g(3, 0, 2, 0));
        assertThat(RoomGroupSplit.split(3, 7, 0, 4, 2, 4)).containsExactlyElementsOf(g(3, 0, 2, 0, 2, 0));
        assertThat(RoomGroupSplit.split(3, 6, 0, 2, 0, 2)).containsExactlyElementsOf(g(2, 0, 2, 0, 2, 0));
    }

    @Test
    void childrenGoToTheEmptiestRoomFirstOneOnATie() {
        // 2 rooms, 2 adults + 2 children: one child each
        assertThat(RoomGroupSplit.split(2, 2, 2, 2, 1, 3)).containsExactlyElementsOf(g(1, 1, 1, 1));
        // 3 adults over 2 rooms: (2,1), the first child joins the room with 1 person, the second the tie goes to room 1
        assertThat(RoomGroupSplit.split(2, 3, 1, 3, 2, 4)).containsExactlyElementsOf(g(2, 0, 1, 1));
        assertThat(RoomGroupSplit.split(2, 3, 2, 3, 2, 4)).containsExactlyElementsOf(g(2, 1, 1, 1));
        // ties go to the first room
        assertThat(RoomGroupSplit.split(2, 3, 2, 3, 2, 3)).containsExactlyElementsOf(g(2, 1, 1, 1));
        assertThat(RoomGroupSplit.split(2, 2, 3, 2, 2, 3)).containsExactlyElementsOf(g(1, 2, 1, 1));
    }

    @Test
    void roomsNeededIsTheSmallestWorkingNumberOverTheHotelsRoomTypes() {
        List<int[]> doubleOnly = List.of(new int[] {2, 0, 2});
        List<int[]> family = List.of(new int[] {3, 1, 4});
        List<int[]> both = List.of(new int[] {2, 0, 2}, new int[] {3, 1, 4});
        assertThat(RoomGroupSplit.roomsNeeded(doubleOnly, 5, 0)).isEqualTo(3);
        assertThat(RoomGroupSplit.roomsNeeded(family, 7, 0)).isEqualTo(3);
        assertThat(RoomGroupSplit.roomsNeeded(both, 7, 0)).isEqualTo(3);
        assertThat(RoomGroupSplit.roomsNeeded(both, 2, 0)).isEqualTo(1);
        assertThat(RoomGroupSplit.roomsNeeded(family, 2, 3)).isNull();
        assertThat(RoomGroupSplit.roomsNeeded(family, 3, 3)).isEqualTo(3);
        // no number helps: children never fit, or more than ten rooms would be needed
        assertThat(RoomGroupSplit.roomsNeeded(doubleOnly, 4, 1)).isNull();
        assertThat(RoomGroupSplit.roomsNeeded(doubleOnly, 21, 0)).isNull();
        assertThat(RoomGroupSplit.roomsNeeded(List.of(), 2, 0)).isNull();
    }

    private static DailyRate rate(int occupancy, String amount, String currency) {
        DailyRate r = new DailyRate();
        r.setOccupancy(occupancy);
        r.setAmount(new BigDecimal(amount));
        r.setCurrency(currency);
        return r;
    }

    @Test
    void nightPriceIsTheSumOfTheRateOfEveryRoom() {
        OccupancyRateResolver resolver = new OccupancyRateResolver();
        List<DailyRate> rows = List.of(rate(2, "100", "TRY"), rate(3, "140", "TRY"), rate(4, "181", "TRY"));
        // 2 rooms, 4 adults = 2 x rate(2), not 2 x rate(4)
        assertThat(RoomGroupSplit.priceNight(g(2, 0, 2, 0), 4, rows, resolver).amount()).isEqualByComparingTo("200");
        // 2 rooms, 5 adults = rate(3) + rate(2)
        assertThat(RoomGroupSplit.priceNight(g(3, 0, 2, 0), 4, rows, resolver).amount()).isEqualByComparingTo("240");
        // a room nobody can price makes the night unpriced
        assertThat(RoomGroupSplit.priceNight(g(4, 0, 2, 0), 3, rows, resolver)).isNull();
        // different currencies in one night are flagged
        List<DailyRate> mixed = List.of(rate(2, "100", "TRY"), rate(3, "140", "EUR"));
        assertThat(RoomGroupSplit.priceNight(g(3, 0, 2, 0), 4, mixed, resolver).mixedCurrency()).isTrue();
    }

    @Test
    void withAgesHandsTheAgesOutRoomByRoomAsTheLimitedSplitPlacedTheChildren() {
        // a room takes at most one child: the second child goes into the second room, the ages follow in the given order
        List<RoomGuestsResponse> split = RoomGroupSplit.split(2, 2, 2, 2, 1, 3);
        assertThat(split).isEqualTo(g(1, 1, 1, 1));
        var rooms = RoomGroupSplit.withAges(split, List.of(4, 9));
        assertThat(rooms).extracting(com.waylo.hotelservice.dto.RoomGuestAgesResponse::childrenAges)
                .containsExactly(List.of(4), List.of(9));
        // 3 adults, 3 children, at most 2 children a room: 1. oda 2+1 (age 7), 2. oda 1+2 (ages 3, 12)
        var three = RoomGroupSplit.withAges(RoomGroupSplit.split(2, 3, 3, 3, 2, 4), List.of(7, 3, 12));
        assertThat(three).extracting(com.waylo.hotelservice.dto.RoomGuestAgesResponse::adults).containsExactly(2, 1);
        assertThat(three).extracting(com.waylo.hotelservice.dto.RoomGuestAgesResponse::childrenAges)
                .containsExactly(List.of(7), List.of(3, 12));
        // nothing is guessed when the counts and the ages do not match or the room type cannot take the group
        assertThat(RoomGroupSplit.withAges(split, List.of(4))).isNull();
        assertThat(RoomGroupSplit.withAges(RoomGroupSplit.split(2, 2, 3, 2, 1, 3), List.of(1, 2, 3))).isNull();
    }
}
