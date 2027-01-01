package com.waylo.packagebookingservice.tripideas;

import com.waylo.packagebookingservice.client.TripBusClient;
import com.waylo.packagebookingservice.client.TripFlightClient;
import com.waylo.packagebookingservice.client.TripStaysClient;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * TRIP-BUDGET-CONTRACT (D141): the pure merge of the three answers into the honest list. A sum exists only when the stay
 * and both legs of one transport are known; otherwise the line is "yol hariç". Sorted: known sum within the budget
 * (cheapest first), then stay within the budget without a known way, then the rest (over budget).
 */
public final class TripIdeas {

    private static final Locale TR = Locale.forLanguageTag("tr");

    private TripIdeas() { }

    public record Party(int adults, List<Integer> childrenAges) {
        /** Seated flight children: 2..17 on the travel date (FLIGHT-CHILDREN-CONTRACT 7, 8). */
        public int flightChildren() { return (int) childrenAges.stream().filter(a -> a >= 2).count(); }
        /** Lap infants: under 2, no seat, free, no service fee. */
        public int infants() { return (int) childrenAges.stream().filter(a -> a < 2).count(); }
        /** On the bus every passenger has a seat at the trip fare. */
        public int busSeats() { return adults + childrenAges.size(); }
        public int flightSeated() { return adults + flightChildren(); }
    }

    /** One way of travel there and back with its party total; arrivesLate = the outbound arrives after the check-in day. */
    public record Way(String mode, BigDecimal total, String outCompany, java.time.LocalDateTime outDeparture,
                      java.time.LocalDateTime outArrival, java.time.LocalDateTime backDeparture, boolean arrivesLate) { }

    public record Stay(java.util.UUID hotelId, String hotelName, Integer stars, int nights, BigDecimal total) { }

    public record Idea(String city, Stay stay, Way bus, Way flight, String known, BigDecimal sum, boolean fitsBudget,
                       boolean origin) { }

    public record Answer(List<Idea> items, List<String> missing, java.time.Instant pricedAt) { }

    static String fold(String s) {
        return s == null ? "" : s.trim().toLowerCase(TR).replace('ı', 'i').replace('ö', 'o').replace('ü', 'u')
                .replace('ş', 's').replace('ç', 'c').replace('ğ', 'g').replace("i̇", "i");
    }

    public static List<Idea> merge(String origin, List<TripStaysClient.CityStay> stays, List<TripBusClient.CityTrips> bus,
                                   List<TripFlightClient.CityFares> flights, Party party, BigDecimal flightFeePerLeg,
                                   BigDecimal budget) {
        Map<String, TripBusClient.CityTrips> byBus = new LinkedHashMap<>();
        if (bus != null) bus.forEach(b -> byBus.putIfAbsent(fold(b.city()), b));
        Map<String, TripFlightClient.CityFares> byFlight = new LinkedHashMap<>();
        if (flights != null) flights.forEach(f -> byFlight.putIfAbsent(fold(f.city()), f));
        String home = fold(origin);
        List<Idea> out = new ArrayList<>();
        for (TripStaysClient.CityStay s : stays) {
            String key = fold(s.city());
            Stay stay = new Stay(s.hotelId(), s.hotelName(), s.starRating(), s.nights(), money(s.total().amount()));
            boolean atHome = key.equals(home);
            Way b = atHome ? null : busWay(byBus.get(key), party);
            Way f = atHome ? null : flightWay(byFlight.get(key), party, flightFeePerLeg);
            // a way that arrives on the check-in day wins over one that loses a paid night, then the cheaper
            Way cheaper = b == null ? f : f == null ? b : b.arrivesLate() != f.arrivesLate() ? (b.arrivesLate() ? f : b)
                    : b.total().compareTo(f.total()) <= 0 ? b : f;
            BigDecimal sum = atHome ? stay.total() : cheaper == null ? null : stay.total().add(cheaper.total());
            String known = atHome ? "STAY_AT_HOME" : cheaper == null ? "STAY_ONLY" : "STAY_AND_" + cheaper.mode();
            BigDecimal shown = sum != null ? sum : stay.total();
            out.add(new Idea(s.city(), stay, b, f, known, sum, budget == null || shown.compareTo(budget) <= 0, atHome));
        }
        out.sort(Comparator.comparingInt((Idea i) -> rank(i)).thenComparing(i -> i.sum() != null ? i.sum() : i.stay().total())
                .thenComparing(Idea::city));
        return out;
    }

    /** 0 known sum within the budget, 1 stay within the budget without a known way, 2 over the budget. */
    static int rank(Idea i) {
        if (!i.fitsBudget()) return 2;
        return i.sum() != null ? 0 : 1;
    }

    static Way busWay(TripBusClient.CityTrips t, Party party) {
        if (t == null || t.out() == null || t.back() == null) return null;
        BigDecimal seats = BigDecimal.valueOf(party.busSeats());
        BigDecimal total = t.out().price().multiply(seats).add(t.back().price().multiply(seats));
        return new Way("BUS", money(total), t.out().companyName(), t.out().departureAt(), t.out().arrivalAt(),
                t.back().departureAt(), t.out().arrivesLate());
    }

    static Way flightWay(TripFlightClient.CityFares c, Party party, BigDecimal feePerLeg) {
        if (c == null || c.out() == null || c.back() == null) return null;
        BigDecimal fee = feePerLeg == null ? BigDecimal.ZERO : feePerLeg.multiply(BigDecimal.valueOf(2L * party.flightSeated()));
        BigDecimal total = c.out().groupTotal().add(c.back().groupTotal()).add(fee);
        java.time.ZoneId tr = java.time.ZoneId.of("Europe/Istanbul");
        return new Way("FLIGHT", money(total), c.out().airline(), local(c.out().departureTime(), tr), local(c.out().arrivalTime(), tr),
                local(c.back().departureTime(), tr), c.out().arrivesLate());
    }

    private static java.time.LocalDateTime local(java.time.Instant i, java.time.ZoneId z) {
        return i == null ? null : java.time.LocalDateTime.ofInstant(i, z);
    }

    static BigDecimal money(BigDecimal v) {
        return v.setScale(2, RoundingMode.HALF_UP);
    }

    /** The bounds of hog's addition 3: nights 1..30, check-in today..330 days ahead, party like the hotel search. */
    public static String invalid(LocalDate today, LocalDate in, LocalDate out, Party p, String origin) {
        if (origin == null || origin.isBlank() || origin.length() > 80) return "origin";
        if (in == null || out == null || in.isBefore(today) || in.isAfter(today.plusDays(330))) return "checkIn";
        long n = java.time.temporal.ChronoUnit.DAYS.between(in, out);
        if (n < 1 || n > 30) return "checkOut";
        if (p.adults() < 1 || p.adults() > 9 || p.childrenAges().size() > 8 || p.childrenAges().stream().anyMatch(a -> a == null || a < 0 || a > 17)
                || p.adults() + p.childrenAges().size() > 10) return "party";
        return null;
    }
}
