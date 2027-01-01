package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightOffer;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.OfferSearch;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.Segment;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * i2-4 (Gamze): every Duffel offer belongs to one offer request, and once ONE offer of a request is booked Duffel refuses
 * all others ("offer_request_already_booked"). Search results are shared through the router cache, so this remembers
 * for each offer where it came from (request, search, the flight it is) and which requests are used. Kept in memory for
 * a few hours (offers live 30 min): after a restart an unknown offer is simply searched again by the customer.
 */
public class OfferLineage {

    static final Duration KEEP = Duration.ofHours(3);

    /** The flight an offer is, for finding it again: every segment's number and departure, the cabin and the fare rules. */
    public record Signature(List<String> segments, String cabin, Object baggage, Object refund, Object change) {
        static Signature of(FlightOffer o) {
            List<String> segs = (o.segments() == null || o.segments().isEmpty()
                    ? List.of(o.flightNumber() + "@" + o.departureTime())
                    : o.segments().stream().map(OfferLineage::seg).toList());
            return new Signature(segs, o.cabin(), o.baggage(), o.refund(), o.change());
        }
        boolean sameFlight(Signature other) { return segments.equals(other.segments) && java.util.Objects.equals(cabin, other.cabin); }
        boolean sameConditions(Signature other) {
            return java.util.Objects.equals(baggage, other.baggage) && java.util.Objects.equals(refund, other.refund)
                    && java.util.Objects.equals(change, other.change);
        }
    }

    public record Origin(String requestId, OfferSearch search, Signature signature, Instant at) {}

    private final Map<String, Origin> origins = new ConcurrentHashMap<>();
    private final Map<String, Instant> usedRequests = new ConcurrentHashMap<>();
    private final Clock clock;

    public OfferLineage(Clock clock) {
        this.clock = clock;
    }

    static String seg(Segment s) {
        return s.flightNumber() + "@" + s.departureTime();
    }

    /** After a search: each offer of the request with the search that found it. */
    public void remember(String requestId, OfferSearch search, String duffelOfferId, FlightOffer offer) {
        if (requestId == null || requestId.isBlank() || duffelOfferId == null) return;
        Instant now = clock.instant();
        origins.put(duffelOfferId, new Origin(requestId, search, Signature.of(offer), now));
        if (origins.size() % 200 == 0) sweep(now);
    }

    public Optional<Origin> originOf(String duffelOfferId) {
        return duffelOfferId == null ? Optional.empty() : Optional.ofNullable(origins.get(duffelOfferId));
    }

    /** A hold or order was made on this offer (or Duffel said its request is booked): every sibling offer is dead. */
    public void markUsed(String duffelOfferId) {
        originOf(duffelOfferId).ifPresent(o -> usedRequests.put(o.requestId(), clock.instant()));
    }

    /** True when the offer's request is booked: nobody may be offered it any more. */
    public boolean isDead(String duffelOfferId) {
        return originOf(duffelOfferId).map(o -> usedRequests.containsKey(o.requestId())).orElse(false);
    }

    private void sweep(Instant now) {
        Instant limit = now.minus(KEEP);
        origins.values().removeIf(o -> o.at().isBefore(limit));
        usedRequests.values().removeIf(at -> at.isBefore(limit));
    }
}
