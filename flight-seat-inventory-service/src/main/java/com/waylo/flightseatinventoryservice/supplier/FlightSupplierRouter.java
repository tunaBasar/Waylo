package com.waylo.flightseatinventoryservice.supplier;

import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.exception.ConflictException;
import com.waylo.flightseatinventoryservice.exception.ResourceNotFoundException;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.*;
import com.waylo.flightseatinventoryservice.supplier.duffel.DuffelFlightSupplier;
import com.waylo.flightseatinventoryservice.supplier.duffel.DuffelOfferCodec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Routes offers and holds to INTERNAL or DUFFEL (DUFFEL-ADAPTER-CONTRACT.md 2.1). Search asks both in parallel; a
 * Duffel failure or timeout never fails the search (INTERNAL offers plus partial = true). Offer calls go by the "DFL."
 * prefix, hold calls by where the hold is stored. Without the Duffel bean everything is INTERNAL as before.
 */
@Service
public class FlightSupplierRouter {

    private static final Logger log = LoggerFactory.getLogger(FlightSupplierRouter.class);
    static final Duration CACHE_TTL = Duration.ofMinutes(2);

    /** Offers sorted by departure then price; partial = Duffel did not answer (header X-Waylo-Partial: DUFFEL). */
    public record SearchResult(List<FlightOffer> offers, boolean partial) {}

    private record CacheKey(String from, String to, LocalDate date, int adults, String cabin, List<Integer> childAges,
                            List<Integer> infantAges) {}

    private record CacheEntry(Instant at, List<FlightOffer> offers) {}

    private final InternalFlightSupplier internal;
    private final Optional<DuffelFlightSupplier> duffel;
    private final Clock clock;
    private final long duffelWaitMs;
    private final Map<CacheKey, CacheEntry> cache = new ConcurrentHashMap<>();
    private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();

    public FlightSupplierRouter(InternalFlightSupplier internal, ObjectProvider<DuffelFlightSupplier> duffel, Clock clock,
                                @Value("${waylo.flight.duffel.request-timeout-ms:15000}") long requestTimeoutMs) {
        this.internal = internal;
        this.duffel = Optional.ofNullable(duffel.getIfAvailable());
        this.clock = clock;
        this.duffelWaitMs = requestTimeoutMs + 1000;
    }

    public boolean duffelActive() { return duffel.isPresent(); }

    public SearchResult search(OfferSearch s) {
        AirportPair pair = AirportPair.of(s.from(), s.to());
        OfferSearch normalised = new OfferSearch(pair.from(), pair.to(), s.date(), s.adults(), s.cabin(), s.childAges(),
                s.infantAges());
        // D112: Duffel sells 1..9 adults (InternalFlightSupplier checks the same range and fails the search outside it)
        CompletableFuture<List<FlightOffer>> remote = duffel.isPresent() && s.adults() >= 1
                && s.adults() <= InternalFlightSupplier.MAX_ADULTS
                ? CompletableFuture.supplyAsync(() -> duffelOffers(normalised), executor)
                : null;
        List<FlightOffer> all = new ArrayList<>(internal.searchOffers(normalised));
        boolean partial = false;
        if (remote != null) {
            try {
                all.addAll(remote.get(duffelWaitMs, TimeUnit.MILLISECONDS));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                partial = true;
            } catch (Exception e) {
                remote.cancel(true);
                Throwable cause = e.getCause() != null ? e.getCause() : e;
                log.warn("Duffel search {}-{} {} failed, INTERNAL offers only: {}", pair.from(), pair.to(), s.date(),
                        cause.getClass().getSimpleName());
                partial = true;
            }
        }
        all.sort(Comparator.comparing(FlightOffer::departureTime).thenComparing(FlightOffer::totalAmount));
        return new SearchResult(all, partial);
    }

    private List<FlightOffer> duffelOffers(OfferSearch s) {
        CacheKey key = new CacheKey(s.from(), s.to(), s.date(), s.adults(), s.cabinOrEconomy(), s.childAges(),
                s.infantAges());
        Instant now = clock.instant();
        CacheEntry hit = cache.get(key);
        // i2-4 (1): an entry with an offer whose request somebody booked is dropped: all its offers are dead for everyone
        if (hit != null && hit.offers().stream().anyMatch(o -> duffel.orElseThrow().isDead(o.offerId()))) {
            cache.remove(key, hit);
            hit = null;
        }
        if (hit != null && hit.at().plus(CACHE_TTL).isAfter(now)) {
            return hit.offers().stream().filter(o -> o.expiresAt().isAfter(now)).toList();
        }
        List<FlightOffer> offers = duffel.orElseThrow().searchOffers(s);
        cache.entrySet().removeIf(e -> !e.getValue().at().plus(CACHE_TTL).isAfter(now));
        cache.put(key, new CacheEntry(now, offers));
        return offers;
    }

    /** i2-4 (3): the same flight searched again for a dead, used or expired offer (DUFFEL only; INTERNAL is GONE). */
    public DuffelFlightSupplier.Refind refind(String offerId) {
        if (!DuffelOfferCodec.isDuffel(offerId)) return new DuffelFlightSupplier.Refind(DuffelFlightSupplier.RefindKind.GONE, null, null, null);
        return requireDuffel().refind(offerId);
    }

    /** i2-4 (hog): the detail page's own offer request (DUFFEL only; INTERNAL keeps its offer: SHARED). */
    public DuffelFlightSupplier.Refind ownOffer(String offerId) {
        if (!DuffelOfferCodec.isDuffel(offerId) || duffel.isEmpty()) return new DuffelFlightSupplier.Refind(DuffelFlightSupplier.RefindKind.SHARED, null, null, null);
        return duffel.get().ownOffer(offerId);
    }

    public FlightOffer getOffer(String offerId, int adults) {
        return getOffer(offerId, adults, List.of(), List.of());
    }

    /** Re-pricing for a party (FLIGHT-CHILDREN-CONTRACT.md 1); counts other than the offer's are a 422. */
    public FlightOffer getOffer(String offerId, int adults, List<Integer> childAges, List<Integer> infantAges) {
        OfferSearch.requireParty(adults, childAges, infantAges);
        if (DuffelOfferCodec.isDuffel(offerId)) {
            InternalFlightSupplier.requireAdults(adults);
            return requireDuffel().getOffer(offerId, adults, childAges.size(), infantAges.size());
        }
        return internal.getOffer(offerId, adults, childAges.size(), infantAges.size());
    }

    public FlightHold hold(HoldCommand c) {
        if (DuffelOfferCodec.isDuffel(c.offerId())) return requireDuffel().hold(c);
        if (!c.seatsOrEmpty().isEmpty()) {
            // SEAT-MAP-CONTRACT.md 6.3: INTERNAL offers keep seatNumber
            throw new BusinessRuleException(SEATS_NOT_SUPPORTED, SEATS_NOT_SUPPORTED_TEXT);
        }
        if (!c.bagsOrEmpty().isEmpty()) {
            throw new BusinessRuleException("EXTRAS_NOT_AVAILABLE", EXTRAS_NOT_AVAILABLE_TEXT);
        }
        return internal.hold(c);
    }

    static final String SEATS_NOT_SUPPORTED = "SEATS_NOT_SUPPORTED";
    static final String SEATS_NOT_SUPPORTED_TEXT = "Bu uçuşta koltuk haritasından koltuk seçimi yapılamaz.";
    static final String SEAT_MAP_NOT_AVAILABLE_TEXT = "Bu uçuş için havayolu koltuk haritası sunulmuyor.";

    /** Duffel seat map (SEAT-MAP-CONTRACT.md 6.2); INTERNAL offers: 404 SEAT_MAP_NOT_AVAILABLE (they use section 1). */
    public SeatMap seatMap(String offerId) {
        if (!DuffelOfferCodec.isDuffel(offerId) || duffel.isEmpty()) {
            throw new ResourceNotFoundException("SEAT_MAP_NOT_AVAILABLE", SEAT_MAP_NOT_AVAILABLE_TEXT, true);
        }
        return duffel.get().seatMap(offerId);
    }

    static final String EXTRAS_NOT_AVAILABLE_TEXT = "Bu uçuş için ek hizmet sunulmuyor.";

    /** Duffel extra bags (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 2); INTERNAL offers: 404 EXTRAS_NOT_AVAILABLE. */
    public OfferExtras extras(String offerId) {
        if (!DuffelOfferCodec.isDuffel(offerId) || duffel.isEmpty()) {
            throw new ResourceNotFoundException("EXTRAS_NOT_AVAILABLE", EXTRAS_NOT_AVAILABLE_TEXT, true);
        }
        return duffel.get().extras(offerId);
    }

    public FlightHold getHold(UUID id) { return forHold(id).getHold(id); }

    public FlightHold confirm(UUID id) { return forHold(id).issueTicket(id); }

    public FlightHold release(UUID id) { return forHold(id).cancel(id); }

    public RefundQuote refundQuote(UUID id) { return forHold(id).refundQuote(id); }

    public FlightHold extend(UUID id, Instant until) {
        if (isDuffelHold(id)) {
            throw new ConflictException("HOLD_NOT_EXTENDABLE", "A Duffel hold follows the airline's deadline");
        }
        return internal.extendHold(id, until);
    }

    /** Second step of the DUFFEL customer cancel (DUFFEL-ADAPTER-CONTRACT.md 3.5). */
    public RefundQuote confirmRefund(UUID id, String quoteId) {
        if (!isDuffelHold(id)) {
            throw new ConflictException("CANCEL_NOT_AVAILABLE", "Only DUFFEL items use a refund quote confirmation");
        }
        return duffel.orElseThrow().confirmRefund(id, quoteId);
    }

    /** Expires DUFFEL holds (the scheduler calls this next to the INTERNAL expiry). */
    public int expireDuffelHolds() {
        return duffel.map(DuffelFlightSupplier::expireHolds).orElse(0);
    }

    /** Settles DUFFEL tickets whose first try ended TICKETING_UNKNOWN (minute job). */
    public int resolveDuffelTickets() {
        return duffel.map(DuffelFlightSupplier::resolveUnknownTickets).orElse(0);
    }

    /** Admin list of late DUFFEL tickets and holds in review (fox D98); empty when the adapter is off. */
    public List<DuffelFlightSupplier.LateTicket> lateDuffelTickets() {
        return duffel.map(DuffelFlightSupplier::lateTickets).orElse(List.of());
    }

    /** Admin "Duffel'de iptal et" (fox D98). */
    public FlightHold cancelDuffelLateTicket(UUID holdId) {
        if (!isDuffelHold(holdId)) throw new ResourceNotFoundException("Supplier hold not found: " + holdId);
        return duffel.orElseThrow().cancelAtDuffel(holdId);
    }

    private FlightSupplier forHold(UUID id) {
        return isDuffelHold(id) ? duffel.orElseThrow() : internal;
    }

    private boolean isDuffelHold(UUID id) {
        return duffel.isPresent() && duffel.get().owns(id);
    }

    private DuffelFlightSupplier requireDuffel() {
        return duffel.orElseThrow(() -> new BusinessRuleException("INVALID_OFFER", "Offer id is not valid"));
    }
}
