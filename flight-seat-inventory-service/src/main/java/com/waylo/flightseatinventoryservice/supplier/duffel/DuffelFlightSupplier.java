package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.client.PackageTicketingClient;
import com.waylo.flightseatinventoryservice.client.SupplierLedgerClient;
import com.waylo.flightseatinventoryservice.domain.SupplierHold;
import com.waylo.flightseatinventoryservice.domain.SupplierHold.Status;
import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.exception.ConflictException;
import com.waylo.flightseatinventoryservice.exception.ResourceNotFoundException;
import com.waylo.flightseatinventoryservice.exception.ServiceUnavailableException;
import com.waylo.flightseatinventoryservice.repository.SupplierHoldRepository;
import com.waylo.flightseatinventoryservice.supplier.PaidSupplierAdapter;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.*;
import com.waylo.flightseatinventoryservice.supplier.fx.TcmbFxService;
import feign.FeignException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Conditional;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Paid supplier adapter for Duffel (DUFFEL-ADAPTER-CONTRACT.md sections 2 and 3). Exists only when the token is set.
 * Duffel calls are made outside database transactions; the hold row is the state machine.
 */
@Service
@Conditional(DuffelEnabledCondition.class)
public class DuffelFlightSupplier implements PaidSupplierAdapter {

    private static final Logger log = LoggerFactory.getLogger(DuffelFlightSupplier.class);
    public static final String CODE = DuffelOfferMapper.SUPPLIER;
    static final int MAX_OFFERS = 40;
    static final String AIRLINE_CREDITS = "airline_credits";
    static final String CANCEL_NOT_AVAILABLE_TEXT = "Bu bilet çevrim içi iptal edilemiyor. Destek talebi açabilirsiniz.";
    static final String QUOTE_EXPIRED_TEXT =
            "İade teklifinin süresi doldu. Tutar yeniden hesaplandı, lütfen tekrar onaylayın.";
    static final String AIRLINE_CREDITS_TEXT = "İade, havayolu kredisi olarak verilir; kod e-postayla gönderilir.";

    private final DuffelClient duffel;
    private final TcmbFxService fx;
    private final DuffelOfferCodec codec;
    private final SupplierHoldRepository holds;
    private final SupplierLedgerClient ledger;
    private final PackageTicketingClient packageTicketing;
    private final Clock clock;
    private final BigDecimal bufferPercent;
    private final Duration offerTtl;
    private final Duration holdTtl;
    private final Duration salesCutoff;

    public DuffelFlightSupplier(DuffelClient duffel, TcmbFxService fx, DuffelOfferCodec codec,
                                SupplierHoldRepository holds, SupplierLedgerClient ledger,
                                PackageTicketingClient packageTicketing, Clock clock,
                                @Value("${waylo.flight.duffel.fx-buffer-percent:0}") BigDecimal bufferPercent,
                                @Value("${waylo.flight.offer-ttl-minutes:10}") long offerTtlMinutes,
                                @Value("${waylo.flight.hold-ttl-minutes:15}") long holdTtlMinutes,
                                @Value("${waylo.flight.sales-cutoff-minutes:120}") long salesCutoffMinutes) {
        this.duffel = duffel;
        this.fx = fx;
        this.codec = codec;
        this.holds = holds;
        this.ledger = ledger;
        this.packageTicketing = packageTicketing;
        this.clock = clock;
        this.bufferPercent = bufferPercent;
        this.offerTtl = Duration.ofMinutes(offerTtlMinutes);
        this.holdTtl = Duration.ofMinutes(holdTtlMinutes);
        this.salesCutoff = Duration.ofMinutes(salesCutoffMinutes);
        this.lineage = new OfferLineage(clock);
    }

    /** i2-4: where each offer came from and which offer requests are already booked. */
    final OfferLineage lineage; // package-private: tests mark a request as booked

    /** True when the offer's request was booked by anybody: the offer is dead for everyone (router cache, detail). */
    public boolean isDead(String wayloOfferId) {
        if (!DuffelOfferCodec.isDuffel(wayloOfferId)) return false;
        try {
            return lineage.isDead(codec.decodeIgnoringExpiry(wayloOfferId).duffelOfferId());
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** SAME: the same flight and conditions at the same price; CHANGED: the same flight at another price; GONE: not found. */
    public enum RefindKind { SAME, CHANGED, GONE, SHARED }

    /** i2-4 (hog): own offer requests of detail pages, at most this many at once; Duffel gets this long to answer. */
    static final int OWN_SEARCHES_AT_ONCE = 8;
    static final Duration OWN_SEARCH_WAIT = Duration.ofSeconds(6);
    private final java.util.concurrent.Semaphore ownSearches = new java.util.concurrent.Semaphore(OWN_SEARCHES_AT_ONCE);
    private final java.util.concurrent.atomic.AtomicLong ownSearchCount = new java.util.concurrent.atomic.AtomicLong();
    private final java.util.concurrent.ExecutorService ownExecutor = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor();

    /** Own searches made since the start (one per opened detail page), for the log and the ops page. */
    public long ownSearchCount() { return ownSearchCount.get(); }

    /**
     * i2-4 (hog): the detail page fetches its OWN offer request for the flight, so from here on nobody shares a request
     * with another customer. SAME/CHANGED/GONE as refind; SHARED = keep the shared offer as today (unknown origin, too
     * many own searches at once, or Duffel did not answer within 6 s).
     */
    public Refind ownOffer(String wayloOfferId) {
        DuffelOfferCodec.Token t = codec.decodeIgnoringExpiry(wayloOfferId);
        if (lineage.originOf(t.duffelOfferId()).isEmpty()) return new Refind(RefindKind.SHARED, null, t.tryTotal(), null);
        if (!ownSearches.tryAcquire()) return new Refind(RefindKind.SHARED, null, t.tryTotal(), null);
        try {
            long n = ownSearchCount.incrementAndGet();
            if (n % 100 == 0) log.info("Own Duffel offer requests of detail pages so far: {}", n);
            java.util.concurrent.Future<Refind> f = ownExecutor.submit(() -> refind(wayloOfferId));
            try {
                return f.get(OWN_SEARCH_WAIT.toMillis(), java.util.concurrent.TimeUnit.MILLISECONDS);
            } catch (java.util.concurrent.TimeoutException e) {
                f.cancel(true);
                return new Refind(RefindKind.SHARED, null, t.tryTotal(), null);
            } catch (java.util.concurrent.ExecutionException | InterruptedException e) {
                if (e instanceof InterruptedException) Thread.currentThread().interrupt();
                return new Refind(RefindKind.SHARED, null, t.tryTotal(), null);
            }
        } finally {
            ownSearches.release();
        }
    }

    public record Refind(RefindKind kind, FlightOffer offer, BigDecimal oldTotal, BigDecimal newTotal) {}

    /**
     * i2-4 (3): a dead, used or expired offer is searched again with the search that found it (same route, date, cabin and
     * party) and the same flight is looked for: every segment's number and departure, the cabin; then the fare rules
     * (bags, refund, change) and the TRY total decide SAME or CHANGED. An unknown origin (restart) or no match is GONE.
     */
    public Refind refind(String wayloOfferId) {
        DuffelOfferCodec.Token t = codec.decodeIgnoringExpiry(wayloOfferId);
        Optional<OfferLineage.Origin> origin = lineage.originOf(t.duffelOfferId());
        if (origin.isEmpty()) return new Refind(RefindKind.GONE, null, t.tryTotal(), null);
        List<FlightOffer> fresh;
        try {
            fresh = searchOffers(origin.get().search());
        } catch (RuntimeException e) {
            log.warn("Refind search failed for an offer of request {}: {}", origin.get().requestId(), e.getClass().getSimpleName());
            throw e;
        }
        OfferLineage.Signature want = origin.get().signature();
        FlightOffer best = null;
        for (FlightOffer f : fresh) {
            OfferLineage.Signature sig = OfferLineage.Signature.of(f);
            if (!want.sameFlight(sig)) continue;
            boolean better = best == null
                    || (want.sameConditions(sig) && !want.sameConditions(OfferLineage.Signature.of(best)))
                    || (want.sameConditions(sig) == want.sameConditions(OfferLineage.Signature.of(best))
                        && f.groupTotal().subtract(t.tryTotal()).abs().compareTo(best.groupTotal().subtract(t.tryTotal()).abs()) < 0);
            if (better) best = f;
        }
        if (best == null) return new Refind(RefindKind.GONE, null, t.tryTotal(), null);
        // hog 01.01: the same flight and conditions at an equal or lower price goes on without asking (SAME, newTotal tells
        // the quiet line how much it fell); only a dearer price or other conditions ask (CHANGED)
        boolean same = want.sameConditions(OfferLineage.Signature.of(best)) && best.groupTotal().compareTo(t.tryTotal()) <= 0;
        return new Refind(same ? RefindKind.SAME : RefindKind.CHANGED, best, t.tryTotal(), best.groupTotal());
    }

    @Override
    public String code() { return CODE; }

    // ---------- offers (2.2 - 2.5) ----------

    /** Duffel offers in TRY, cheapest 40, departing after the sales cutoff. Empty when no usable FX rate. */
    @Override
    public List<FlightOffer> searchOffers(OfferSearch s) {
        if (s.adults() < 1 || s.adults() > MAX_ADULTS) {
            throw new BusinessRuleException("PASSENGER_COUNT_UNSUPPORTED", "adults must be between 1 and " + MAX_ADULTS);
        }
        JsonNode request;
        try {
            List<Integer> ages = new ArrayList<>(s.childAges());
            ages.addAll(s.infantAges());
            request = ages.isEmpty()
                    ? duffel.searchOffers(s.from(), s.to(), s.date(), s.adults(), s.cabinOrEconomy())
                    : duffel.searchOffers(s.from(), s.to(), s.date(), s.adults(), ages, s.cabinOrEconomy());
        } catch (DuffelApiException e) {
            throw DuffelErrors.map(e);
        }
        Instant now = clock.instant();
        List<FlightOffer> out = new ArrayList<>();
        String requestId = request.path("id").asString("");
        for (JsonNode o : request.path("offers")) {
            Optional<TcmbFxService.Rate> rate = fx.rate(o.path("total_currency").asString());
            if (rate.isEmpty()) return List.of(); // no rate is never invented: hide every Duffel offer
            FlightOffer offer;
            try {
                offer = DuffelOfferMapper.toOffer(o, rate.get(), bufferPercent, codec, now, offerTtl, duffel.testMode());
            } catch (RuntimeException e) {
                log.warn("Skipping unreadable Duffel offer: {}", e.getMessage());
                continue;
            }
            if (!offer.expiresAt().isAfter(now)) continue;
            if (!offer.departureTime().isAfter(now.plus(salesCutoff))) continue;
            lineage.remember(requestId, s, o.path("id").asString(""), offer);
            out.add(offer);
        }
        out.sort(Comparator.comparing(FlightOffer::totalAmount));
        return out.size() > MAX_OFFERS ? List.copyOf(out.subList(0, MAX_OFFERS)) : out;
    }

    /** Re-prices through GET /air/offers/{id} at the offer's own rate: another TRY total is FARE_CHANGED. */
    @Override
    public FlightOffer getOffer(String offerId) {
        return getOffer(offerId, null);
    }

    /** adults: the caller's passenger count (null: not checked); another count than the offer's is a 422. */
    public FlightOffer getOffer(String offerId, Integer adults) {
        return getOffer(offerId, adults, 0, 0);
    }

    /** FLIGHT-CHILDREN-CONTRACT.md 1: adults, children and infants must be the offer's, else PASSENGER_COUNT_MISMATCH. */
    public FlightOffer getOffer(String offerId, Integer adults, int children, int infants) {
        Instant now = clock.instant();
        DuffelOfferCodec.Token t = codec.decode(offerId, now);
        if (lineage.isDead(t.duffelOfferId())) throw new ConflictException("OFFER_EXPIRED", "Offer request already booked, search again");
        JsonNode offer = latestOffer(t.duffelOfferId(), now);
        TcmbFxService.Rate rate = new TcmbFxService.Rate(t.supplierCurrency(), t.fxRate(), t.fxDate());
        FlightOffer fresh = DuffelOfferMapper.toOffer(offer, rate, bufferPercent, codec, now, offerTtl, duffel.testMode());
        if (adults != null && (adults != fresh.adults() || children != fresh.children() || infants != fresh.infants())) {
            throw new BusinessRuleException("PASSENGER_COUNT_MISMATCH",
                    "This offer is for " + fresh.adults() + " adult(s), " + fresh.children() + " child(ren), "
                            + fresh.infants() + " infant(s); search again for this party");
        }
        // hog 01.01: cheaper goes on (the fresh offer carries the lower price), only dearer is FARE_CHANGED
        if (fresh.groupTotal().compareTo(t.tryTotal()) > 0) {
            throw new ConflictException("FARE_CHANGED", "Fare changed to " + fresh.groupTotal() + " TRY");
        }
        return fresh;
    }

    static final int MAX_ADULTS = 9;

    private JsonNode latestOffer(String duffelOfferId, Instant now) {
        return latestOffer(duffelOfferId, now, false);
    }

    /** withServices: GET /air/offers/{id}?return_available_services=true (bags, DUFFEL-PASSENGERS-BAGS-CONTRACT.md 2). */
    private JsonNode latestOffer(String duffelOfferId, Instant now, boolean withServices) {
        JsonNode offer;
        try {
            offer = withServices ? duffel.getOfferWithServices(duffelOfferId) : duffel.getOffer(duffelOfferId);
        } catch (DuffelApiException e) {
            throw DuffelErrors.map(e);
        }
        String expires = offer.path("expires_at").asString("");
        if (expires.isEmpty() || !Instant.parse(expires).isAfter(now)) {
            throw new ConflictException("OFFER_EXPIRED", "Offer expired, search again");
        }
        return offer;
    }

    // ---------- seat map (SEAT-MAP-CONTRACT.md 6.1, 6.2) ----------

    static final Duration SEAT_MAP_CACHE = Duration.ofSeconds(60);
    static final String SEAT_UNAVAILABLE_TEXT = "Seçtiğiniz koltuk artık boş değil. Lütfen başka bir koltuk seçin.";
    static final String SEAT_SEPARATOR = " · ";

    private record CachedSeatMap(Instant at, SeatMap map) {}

    private final java.util.Map<String, CachedSeatMap> seatMapCache = new java.util.concurrent.ConcurrentHashMap<>();

    /**
     * The offer's seat map in TRY, cached per Duffel offer for at most 60 s. No map from Duffel (empty data or a Duffel
     * error): segments []. A gone offer stays OFFER_EXPIRED like the offer endpoint.
     */
    public SeatMap seatMap(String offerId) {
        Instant now = clock.instant();
        DuffelOfferCodec.Token t = codec.decode(offerId, now);
        CachedSeatMap hit = seatMapCache.get(t.duffelOfferId());
        if (hit != null && hit.at().plus(SEAT_MAP_CACHE).isAfter(now)) {
            return new SeatMap(offerId, hit.map().currency(), hit.map().segments());
        }
        JsonNode offer = latestOffer(t.duffelOfferId(), now);
        TcmbFxService.Rate rate = new TcmbFxService.Rate(t.supplierCurrency(), t.fxRate(), t.fxDate());
        SeatMap map;
        try {
            map = DuffelSeatMapMapper.toSeatMap(offerId, duffel.getSeatMaps(t.duffelOfferId()), offer, rate, bufferPercent);
        } catch (DuffelApiException e) {
            log.info("No Duffel seat map for offer {} (HTTP {}, {})", t.duffelOfferId(), e.status(), e.code());
            map = new SeatMap(offerId, "TRY", List.of());
        }
        seatMapCache.entrySet().removeIf(e -> !e.getValue().at().plus(SEAT_MAP_CACHE).isAfter(now));
        seatMapCache.put(t.duffelOfferId(), new CachedSeatMap(now, map));
        return map;
    }

    /**
     * A service stored on the hold (V10 seat_services_json, grown in D112). kind null or SEAT: a seat; BAG: a bag with
     * quantity. Amounts are the line totals (bags: per piece x quantity), supplier currency and TRY. passengerIndex null
     * on old rows = 0.
     */
    record StoredSeat(int segmentIndex, String segmentId, String flightNumber, String designator, String serviceId,
                      BigDecimal supplierAmount, BigDecimal tryAmount, boolean refused, String kind, Integer quantity,
                      Integer passengerIndex, String passengerId, List<Integer> segmentIndexes, List<String> segmentIds,
                      Integer maxWeightKg, String bagKind) {
        StoredSeat(int segmentIndex, String segmentId, String flightNumber, String designator, String serviceId,
                   BigDecimal supplierAmount, BigDecimal tryAmount, boolean refused) {
            this(segmentIndex, segmentId, flightNumber, designator, serviceId, supplierAmount, tryAmount, refused,
                    null, null, null, null, null, null, null, null);
        }

        StoredSeat refuse() {
            return new StoredSeat(segmentIndex, segmentId, flightNumber, designator, serviceId, supplierAmount, tryAmount,
                    true, kind, quantity, passengerIndex, passengerId, segmentIndexes, segmentIds, maxWeightKg, bagKind);
        }

        boolean bag() { return KIND_BAG.equals(kind); }

        int qty() { return quantity == null ? 1 : quantity; }

        int pax() { return passengerIndex == null ? 0 : passengerIndex; }
    }

    static final String KIND_SEAT = "SEAT";
    static final String KIND_BAG = "BAG";
    static final String BAG_UNAVAILABLE_TEXT = "Seçtiğiniz bagaj artık sunulmuyor. Lütfen yeniden seçin.";

    /** Duffel extra bags of an offer in TRY (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 2). */
    public OfferExtras extras(String offerId) {
        Instant now = clock.instant();
        DuffelOfferCodec.Token t = codec.decode(offerId, now);
        JsonNode offer = latestOffer(t.duffelOfferId(), now, true);
        TcmbFxService.Rate rate = new TcmbFxService.Rate(t.supplierCurrency(), t.fxRate(), t.fxDate());
        return DuffelBagsMapper.toExtras(offer, rate, bufferPercent);
    }

    /** Maps every bag choice to the offer's service: unknown id or quantity above the maximum is BAG_UNAVAILABLE. */
    static List<StoredSeat> bookBags(JsonNode offer, List<BagChoice> choices, TcmbFxService.Rate rate,
                                     BigDecimal bufferPercent) {
        java.util.Map<String, Integer> wanted = new java.util.LinkedHashMap<>();
        for (BagChoice b : choices) {
            if (b == null || b.id() == null || b.id().isBlank()) throw new IllegalArgumentException("bags need an id");
            int q = b.quantity() == null ? 1 : b.quantity();
            if (q < 0) throw new IllegalArgumentException("bag quantity must not be negative");
            if (q == 0) continue;
            wanted.merge(b.id().trim(), q, Integer::sum);
        }
        List<DuffelBagsMapper.BagService> services = DuffelBagsMapper.bags(offer);
        List<StoredSeat> out = new ArrayList<>();
        for (java.util.Map.Entry<String, Integer> w : wanted.entrySet()) {
            DuffelBagsMapper.BagService s = services.stream().filter(x -> x.id().equals(w.getKey())).findFirst()
                    .filter(x -> x.currency() == null || x.currency().equalsIgnoreCase(rate.currency()))
                    .filter(x -> w.getValue() <= x.maxQuantity())
                    .orElseThrow(() -> new ConflictException("BAG_UNAVAILABLE", BAG_UNAVAILABLE_TEXT));
            BigDecimal qty = BigDecimal.valueOf(w.getValue());
            // per piece converted like the fare, then times the quantity (the price the customer saw)
            BigDecimal unitTry = TcmbFxService.toTry(s.supplierAmount(), rate.rate(), bufferPercent);
            int first = s.segmentIndexes().isEmpty() ? 0 : s.segmentIndexes().get(0);
            out.add(new StoredSeat(first, s.segmentIds().isEmpty() ? null : s.segmentIds().get(0), null, null, s.id(),
                    s.supplierAmount().multiply(qty), unitTry.multiply(qty), false, KIND_BAG, w.getValue(),
                    s.passengerIndex(), s.passengerId(), s.segmentIndexes(), s.segmentIds(), s.maxWeightKg(), s.kind()));
        }
        return out;
    }

    /** Reads the seat map fresh (never the cache) and maps every choice to the passenger's service: else SEAT_UNAVAILABLE. */
    private List<StoredSeat> bookSeats(String duffelOfferId, JsonNode offer, List<SeatChoice> choices,
                                       TcmbFxService.Rate rate, List<StoredPassenger> passengers) {
        // the hold's passengers in the request's order (FLIGHT-CHILDREN-CONTRACT.md 2): passengerIndex is theirs
        List<String> passengerIds = passengers.size() > 1
                ? passengers.stream().map(StoredPassenger::duffelPassengerId).toList()
                : DuffelOfferMapper.passengerIds(offer);
        java.util.Set<String> segmentsSeen = new java.util.HashSet<>();
        java.util.Set<String> designatorsSeen = new java.util.HashSet<>();
        for (SeatChoice s : choices) {
            if (s == null || s.segmentIndex() == null || s.designator() == null || s.designator().isBlank()) {
                throw new IllegalArgumentException("seats need segmentIndex and designator");
            }
            int pax = s.passengerIndexOrZero();
            if (pax < 0 || pax >= Math.max(1, passengerIds.size())) {
                throw new IllegalArgumentException("seat passengerIndex " + pax + " is not a passenger of this offer");
            }
            if (!segmentsSeen.add(pax + "/" + s.segmentIndex())) {
                throw new IllegalArgumentException("At most one seat per passenger and segment");
            }
            if (pax < passengers.size() && passengers.get(pax).infant()) {
                throw new BusinessRuleException("SEAT_NOT_FOR_INFANT", SEAT_NOT_FOR_INFANT_TEXT);
            }
            if (!designatorsSeen.add(s.segmentIndex() + "/" + s.designator().trim().toUpperCase(java.util.Locale.ROOT))) {
                throw new IllegalArgumentException("The same seat is chosen twice");
            }
        }
        JsonNode maps;
        try {
            maps = duffel.getSeatMaps(duffelOfferId);
        } catch (DuffelApiException e) {
            if (e.unavailable()) throw DuffelErrors.map(e);
            throw new ConflictException("SEAT_UNAVAILABLE", SEAT_UNAVAILABLE_TEXT);
        }
        List<StoredSeat> out = new ArrayList<>();
        java.time.LocalDate travelDay = DuffelOfferMapper.departureDate(offer);
        for (SeatChoice s : choices) {
            int pax = s.passengerIndexOrZero();
            String passengerId = passengerIds.isEmpty() ? null : passengerIds.get(pax);
            String designator = s.designator().trim().toUpperCase(java.util.Locale.ROOT);
            if (DuffelSeatMapMapper.exitRow(maps, offer, s.segmentIndex(), designator)
                    && exitRowBarred(passengers, pax, travelDay)) {
                throw new BusinessRuleException("SEAT_EXIT_ROW", SEAT_EXIT_ROW_TEXT);
            }
            DuffelSeatMapMapper.SeatService service = DuffelSeatMapMapper
                    .find(maps, offer, s.segmentIndex(), designator,
                            passengerId)
                    .filter(x -> x.currency() == null || x.currency().equalsIgnoreCase(rate.currency()))
                    .orElseThrow(() -> new ConflictException("SEAT_UNAVAILABLE", SEAT_UNAVAILABLE_TEXT));
            out.add(new StoredSeat(service.segmentIndex(), service.segmentId(), service.flightNumber(),
                    service.designator(), service.serviceId(), service.supplierAmount(),
                    TcmbFxService.toTry(service.supplierAmount(), rate.rate(), bufferPercent), false, KIND_SEAT, 1,
                    pax, passengerId, List.of(service.segmentIndex()),
                    service.segmentId() == null ? List.of() : List.of(service.segmentId()), null, null));
        }
        out.sort(Comparator.comparingInt(StoredSeat::pax).thenComparingInt(StoredSeat::segmentIndex));
        return out;
    }

    static List<StoredSeat> seats(SupplierHold h) {
        if (h.getSeatServicesJson() == null || h.getSeatServicesJson().isBlank()) return List.of();
        return DuffelClient.MAPPER.readValue(h.getSeatServicesJson(), new TypeReference<List<StoredSeat>>() {});
    }

    private static void storeSeats(SupplierHold h, List<StoredSeat> seats) {
        h.setSeatServicesJson(seats.isEmpty() ? null : DuffelClient.MAPPER.writeValueAsString(seats));
    }

    private static BigDecimal seatsSupplier(List<StoredSeat> seats) {
        return seats.stream().map(StoredSeat::supplierAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** The fare part of the held supplier amount (the FARE_CHANGED check stays on the fare). */
    private static BigDecimal fareSupplierAmount(SupplierHold h) {
        return h.getSupplierAmount().subtract(seatsSupplier(seats(h)));
    }

    // ---------- passengers (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3) ----------

    /** One passenger stored on the hold (V11 passengers_json); passportNumber is dropped like the flat column. */
    record StoredPassenger(int index, String duffelPassengerId, String givenName, String familyName, String title,
                           String gender, java.time.LocalDate bornOn, String email, String phone,
                           String passportNumber, String passportCountry, java.time.LocalDate passportExpiry,
                           String passportLast3, String type, Integer infantOf) {

        StoredPassenger(int index, String duffelPassengerId, String givenName, String familyName, String title,
                        String gender, java.time.LocalDate bornOn, String email, String phone,
                        String passportNumber, String passportCountry, java.time.LocalDate passportExpiry,
                        String passportLast3) {
            this(index, duffelPassengerId, givenName, familyName, title, gender, bornOn, email, phone, passportNumber,
                    passportCountry, passportExpiry, passportLast3, null, null);
        }

        static StoredPassenger of(int index, String duffelId, PassengerRules.Validated v) {
            return of(index, duffelId, v, null, null);
        }

        /** type null on adults of one-type parties: the JSON stays as D112 wrote it. */
        static StoredPassenger of(int index, String duffelId, PassengerRules.Validated v, String type, Integer infantOf) {
            String last3 = v.passportNumber() == null ? null
                    : v.passportNumber().substring(Math.max(0, v.passportNumber().length() - 3));
            return new StoredPassenger(index, duffelId, v.givenName(), v.familyName(), v.title(), v.gender(),
                    v.bornOn(), v.email(), v.phone(), v.passportNumber(), v.passportCountry(), v.passportExpiry(), last3,
                    type, infantOf);
        }

        String typeOrAdult() { return type == null ? PassengerTypes.ADULT : type; }

        boolean infant() { return PassengerTypes.INFANT.equals(type); }

        PassengerRules.Validated validated() {
            return new PassengerRules.Validated(givenName, familyName, title, gender, bornOn, email, phone,
                    passportNumber, passportCountry, passportExpiry);
        }

        DuffelClient.Passenger duffel() {
            return duffel(null);
        }

        /** infantPassengerId: the Duffel id of the infant on this adult's lap (FLIGHT-CHILDREN-CONTRACT.md 2). */
        DuffelClient.Passenger duffel(String infantPassengerId) {
            return new DuffelClient.Passenger(duffelPassengerId, title, gender, givenName, familyName, bornOn, email,
                    phone, passportNumber, passportCountry, passportExpiry, infantPassengerId);
        }

        StoredPassenger withoutPassportNumber() {
            return new StoredPassenger(index, duffelPassengerId, givenName, familyName, title, gender, bornOn, email,
                    phone, null, passportCountry, passportExpiry, passportLast3, type, infantOf);
        }
    }

    /** Duffel order passengers: each adult names the infant on its lap as infant_passenger_id. */
    static List<DuffelClient.Passenger> toDuffel(List<StoredPassenger> passengers) {
        List<DuffelClient.Passenger> out = new ArrayList<>();
        for (StoredPassenger p : passengers) {
            String infantId = p.infant() ? null : passengers.stream()
                    .filter(x -> x.infant() && x.infantOf() != null && x.infantOf() == p.index())
                    .map(StoredPassenger::duffelPassengerId).findFirst().orElse(null);
            out.add(p.duffel(infantId));
        }
        return out;
    }

    static final String SEAT_NOT_FOR_INFANT_TEXT = "Kucaktaki bebek için koltuk seçilmez.";

    /** PERSONA-FIXES-CONTRACT 7.4 (same text as the web and the app). */
    static final String SEAT_EXIT_ROW_TEXT =
            "Acil çıkış sırası 18 yaşından küçükler ve kucağında bebek olan yolcular için seçilemez.";

    /**
     * PERSONA-FIXES-CONTRACT 7.4: an exit row is not for a child or infant, an adult younger than 18 on the travel day
     * or an adult who carries a lap infant. A passenger the hold does not know (no list) is not checked.
     */
    static boolean exitRowBarred(List<StoredPassenger> passengers, int pax, java.time.LocalDate travelDay) {
        if (pax < 0 || pax >= passengers.size()) return false;
        StoredPassenger p = passengers.get(pax);
        if (!PassengerTypes.ADULT.equals(p.typeOrAdult())) return true;
        if (passengers.stream().anyMatch(o -> o.infantOf() != null && o.infantOf() == pax)) return true;
        return p.bornOn() != null && travelDay != null
                && java.time.Period.between(p.bornOn(), travelDay).getYears() < 18;
    }

    /**
     * The validated passengers in the offer's order. With a passengers list it must have one entry per passenger of
     * the offer (FLIGHT-CHILDREN-CONTRACT.md 2: adults, children, infants in that order, the counts per type the
     * offer's); without it the old flat fields are the one adult (an offer for more passengers then needs the list).
     */
    static List<StoredPassenger> passengers(HoldCommand c, JsonNode offer, boolean passportRequired) {
        List<String> ids = DuffelOfferMapper.passengerIds(offer);
        List<String> offerTypes = DuffelOfferMapper.passengerTypes(offer);
        int adults = DuffelOfferMapper.adults(offer);
        int everyone = offerTypes.size();
        java.time.LocalDate departure = DuffelOfferMapper.departureDate(offer);
        List<StoredPassenger> out = new ArrayList<>();
        if (c.passengersOrEmpty().isEmpty()) {
            if (everyone != 1) {
                // the flat fields are one passenger: an older client for an offer of several adults; searching again helps
                throw new BusinessRuleException("PASSENGER_COUNT_MISMATCH",
                        "This offer is for " + everyone + " passengers, 1 passenger given");
            }
            out.add(StoredPassenger.of(0, ids.isEmpty() ? null : ids.get(0),
                    PassengerRules.validate(c, departure, passportRequired)));
            return out;
        }
        List<PassengerInput> in = c.passengersOrEmpty();
        List<String> types = new ArrayList<>();
        for (PassengerInput p : in) {
            String type = p == null ? PassengerTypes.ADULT : p.typeOrAdult();
            if (!PassengerTypes.ORDER.contains(type)) {
                throw new IllegalArgumentException("passenger type must be ADULT, CHILD or INFANT");
            }
            types.add(type);
        }
        for (String type : PassengerTypes.ORDER) {
            long given = types.stream().filter(type::equals).count();
            long offered = offerTypes.stream().filter(type::equals).count();
            if (given != offered) {
                throw new BusinessRuleException("PASSENGER_COUNT_MISMATCH",
                        "This offer is for " + adults + " adult(s) and " + (everyone - adults)
                                + " child(ren)/infant(s), " + in.size() + " passengers given");
            }
        }
        for (int i = 1; i < types.size(); i++) {
            if (PassengerTypes.ORDER.indexOf(types.get(i)) < PassengerTypes.ORDER.indexOf(types.get(i - 1))) {
                throw new IllegalArgumentException("passengers must be in the order adults, children, infants");
            }
        }
        List<Integer> infantOf = infantOf(in, types);
        boolean mixed = types.stream().anyMatch(t -> !PassengerTypes.ADULT.equals(t));
        java.time.LocalDate ageDate = DuffelOfferMapper.lastDepartureDate(offer);
        // Duffel passenger ids by type in the offer's order: the k-th CHILD given is the offer's k-th child
        java.util.Map<String, List<Integer>> offerIdxByType = new java.util.HashMap<>();
        for (int k = 0; k < offerTypes.size(); k++) {
            offerIdxByType.computeIfAbsent(offerTypes.get(k), x -> new ArrayList<>()).add(k);
        }
        java.util.Map<String, Integer> seen = new java.util.HashMap<>();
        JsonNode offerPassengers = offer.path("passengers");
        PassengerRules.Validated lead = null;
        for (int i = 0; i < in.size(); i++) {
            String type = types.get(i);
            int n = seen.merge(type, 1, Integer::sum) - 1;
            int offerIdx = offerIdxByType.get(type).get(n);
            PassengerRules.Validated v = PassengerRules.validate(in.get(i), lead, departure, passportRequired, i,
                    type, ageDate);
            Integer askedAge = DuffelOfferMapper.passengerAge(offerPassengers.path(offerIdx));
            if (askedAge != null && java.time.Period.between(v.bornOn(), ageDate).getYears() != askedAge) {
                // Duffel books children and infants by the searched age
                throw new BusinessRuleException("PASSENGER_AGE_MISMATCH", PassengerTypes.AGE_MISMATCH_TEXT);
            }
            if (i == 0) lead = v;
            out.add(StoredPassenger.of(i, offerIdx < ids.size() ? ids.get(offerIdx) : null, v,
                    mixed ? type : null, infantOf.get(i)));
        }
        return out;
    }

    /**
     * The adult index of every infant (others null): the given infantOf, else the first adult without an infant
     * (FLIGHT-CHILDREN-CONTRACT.md 2). infantOf not an adult or an adult with two infants: 422 INVALID_PASSENGERS.
     */
    static List<Integer> infantOf(List<PassengerInput> in, List<String> types) {
        List<Integer> out = new ArrayList<>();
        java.util.Set<Integer> taken = new java.util.HashSet<>();
        for (int i = 0; i < in.size(); i++) {
            if (!PassengerTypes.INFANT.equals(types.get(i))) {
                out.add(null);
                continue;
            }
            Integer given = in.get(i) == null ? null : in.get(i).infantOf();
            Integer adult = given;
            if (adult == null) {
                for (int k = 0; k < types.size(); k++) {
                    if (PassengerTypes.ADULT.equals(types.get(k)) && !taken.contains(k) && !isGivenElsewhere(in, k)) {
                        adult = k;
                        break;
                    }
                }
            }
            if (adult == null || adult < 0 || adult >= types.size() || !PassengerTypes.ADULT.equals(types.get(adult))
                    || !taken.add(adult)) {
                throw new BusinessRuleException("INVALID_PASSENGERS", OfferSearch.INVALID_PASSENGERS_TEXT);
            }
            out.add(adult);
        }
        return out;
    }

    private static boolean isGivenElsewhere(List<PassengerInput> in, int adult) {
        return in.stream().anyMatch(p -> p != null && p.infantOf() != null && p.infantOf() == adult);
    }

    /** The hold's passengers: V11 list, or the flat single-passenger columns on old and one-adult holds. */
    static List<StoredPassenger> storedPassengers(SupplierHold h) {
        if (h.getPassengersJson() != null && !h.getPassengersJson().isBlank()) {
            return DuffelClient.MAPPER.readValue(h.getPassengersJson(), new TypeReference<List<StoredPassenger>>() {});
        }
        return List.of(new StoredPassenger(0, h.getDuffelPassengerId(), h.getPassengerGivenName(),
                h.getPassengerFamilyName(), h.getPassengerTitle(), h.getPassengerGender(), h.getPassengerBornOn(),
                h.getPassengerEmail(), h.getPassengerPhone(), h.getPassportNumber(), h.getPassportCountry(),
                h.getPassportExpiry(), h.getPassportLast3()));
    }

    private static void storePassengers(SupplierHold h, List<StoredPassenger> passengers) {
        h.setPassengersJson(DuffelClient.MAPPER.writeValueAsString(passengers));
    }

    /** Drops every passport number (flat column and V11 list); the last three digits stay. */
    static void dropPassports(SupplierHold h) {
        h.dropPassportNumber();
        if (h.getPassengersJson() != null && !h.getPassengersJson().isBlank()) {
            storePassengers(h, storedPassengers(h).stream().map(StoredPassenger::withoutPassportNumber).toList());
        }
    }

    private static List<DuffelClient.Passenger> duffelPassengers(SupplierHold h) {
        if (h.getPassengersJson() == null || h.getPassengersJson().isBlank()) return List.of(passenger(h));
        return toDuffel(storedPassengers(h));
    }

    // ---------- hold (3.2) ----------

    @Override
    public FlightHold hold(HoldCommand c) {
        if (c.idempotencyKey() == null || c.idempotencyKey().isBlank()) {
            throw new IllegalArgumentException("idempotencyKey is required");
        }
        Optional<SupplierHold> existing = holds.findByIdempotencyKey(c.idempotencyKey());
        if (existing.isPresent()) return toHold(existing.get());

        try {
            return holdOnce(c);
        } catch (ConflictException e) {
            if (!"OFFER_EXPIRED".equals(e.getCode())) throw e;
            // seats and bags are services of the old offer: they are chosen again by the customer, never carried over
            if (!c.seatsOrEmpty().isEmpty() || !c.bagsOrEmpty().isEmpty()) throw e;
            // i2-4 (3): the offer died (its request was booked by somebody, or it expired): the same flight once more
            Refind r = refind(c.offerId());
            if (r.kind() == RefindKind.SAME) {
                log.info("Offer replaced by the same flight at the same price before the hold");
                return holdOnce(c.withOffer(r.offer().offerId()));
            }
            if (r.kind() == RefindKind.CHANGED) {
                throw new ConflictException("FARE_CHANGED", "Fare changed from " + r.oldTotal() + " to " + r.newTotal() + " TRY");
            }
            throw new ConflictException("OFFER_EXPIRED", "Bu uçuş artık satışta değil. Lütfen yeniden arama yapın.");
        }
    }

    private FlightHold holdOnce(HoldCommand c) {
        Instant now = clock.instant();
        DuffelOfferCodec.Token t = codec.decode(c.offerId(), now);
        if (lineage.isDead(t.duffelOfferId())) {
            throw new ConflictException("OFFER_EXPIRED", "Offer request already booked, search again");
        }
        JsonNode offer = latestOffer(t.duffelOfferId(), now, !c.bagsOrEmpty().isEmpty());
        TcmbFxService.Rate rate = new TcmbFxService.Rate(t.supplierCurrency(), t.fxRate(), t.fxDate());
        BigDecimal supplierTotal = new BigDecimal(offer.path("total_amount").asString());
        BigDecimal tryTotal = TcmbFxService.toTry(supplierTotal, rate.rate(), bufferPercent);
        // hog 01.01: a lower price is held and paid (the hold stores tryTotal, the order takes it); only dearer asks
        if (tryTotal.compareTo(t.tryTotal()) > 0) {
            throw new ConflictException("FARE_CHANGED", "Fare changed to " + tryTotal + " TRY");
        }
        if (tryTotal.compareTo(t.tryTotal()) < 0) log.info("Fare fell from {} to {} TRY before the hold: held at the lower price", t.tryTotal(), tryTotal);
        List<Segment> segments = DuffelOfferMapper.segments(offer);
        if (!segments.get(0).departureTime().isAfter(now.plus(salesCutoff))) {
            throw new BusinessRuleException("FLIGHT_NOT_BOOKABLE", "Flight is not open for booking");
        }
        boolean passportRequired = offer.path("passenger_identity_documents_required").asBoolean(false);
        List<StoredPassenger> passengers = passengers(c, offer, passportRequired);
        PassengerRules.Validated p = passengers.get(0).validated();
        String passengerId = passengers.get(0).duffelPassengerId();
        // SEAT-MAP-CONTRACT.md 6.3: seats add their price; the fare check above stays on the fare alone
        List<StoredSeat> seats = new ArrayList<>(c.seatsOrEmpty().isEmpty() ? List.of()
                : bookSeats(t.duffelOfferId(), offer, c.seatsOrEmpty(), rate, passengers));
        // DUFFEL-PASSENGERS-BAGS-CONTRACT.md 2: bags are services of the same kind
        if (!c.bagsOrEmpty().isEmpty()) seats.addAll(bookBags(offer, c.bagsOrEmpty(), rate, bufferPercent));
        BigDecimal seatsTry = seats.stream().map(StoredSeat::tryAmount).reduce(BigDecimal.ZERO, BigDecimal::add);

        Instant expires = min(now.plus(holdTtl), Instant.parse(offer.path("expires_at").asString()));
        JsonNode requirements = offer.path("payment_requirements");
        String orderId = null;
        // Duffel takes no services on hold orders: with seats or bags the hold stays local (like requires_instant_payment)
        if (seats.isEmpty() && !requirements.path("requires_instant_payment").asBoolean(true)) {
            try {
                JsonNode order = passengers.size() == 1
                        ? duffel.createHoldOrder(t.duffelOfferId(), passenger(passengerId, p))
                        : duffel.createHoldOrder(t.duffelOfferId(), toDuffel(passengers));
                orderId = order.path("id").asString();
                lineage.markUsed(t.duffelOfferId()); // i2-4: every other offer of this request is dead now
                String payBy = DuffelOfferMapper.text(order.path("payment_status"), "payment_required_by");
                if (payBy == null) payBy = DuffelOfferMapper.text(requirements, "payment_required_by");
                if (payBy != null) expires = min(expires, Instant.parse(payBy));
            } catch (DuffelApiException e) {
                if (DuffelErrors.requestBooked(e)) lineage.markUsed(t.duffelOfferId());
                // the offer said it can be held, the airline says not: the hold stays local and payment books instant,
                // as with requires_instant_payment (was "passenger data not accepted", 01.01 live BA0117)
                if (!DuffelErrors.holdNotOffered(e)) throw DuffelErrors.map(e, passengers.stream().map(StoredPassenger::type).toList());
                log.info("Duffel took no hold order for {} [{}]: local hold, instant at payment", t.duffelOfferId(), e.code());
            }
        }

        Segment first = segments.get(0);
        Segment last = segments.get(segments.size() - 1);
        SupplierHold h = new SupplierHold();
        h.setId(UUID.randomUUID());
        h.setSupplier(CODE);
        h.setIdempotencyKey(c.idempotencyKey());
        h.setOrderCorrelationId(c.orderCorrelationId());
        h.setPrincipalUserId(c.principalUserId());
        h.setDuffelOfferId(t.duffelOfferId());
        h.setDuffelOrderId(orderId);
        h.setDuffelPassengerId(passengerId);
        h.setPassengerGivenName(p.givenName());
        h.setPassengerFamilyName(p.familyName());
        h.setPassengerTitle(p.title());
        h.setPassengerGender(p.gender());
        h.setPassengerBornOn(p.bornOn());
        h.setPassengerEmail(p.email());
        h.setPassengerPhone(p.phone());
        h.setPassportNumber(p.passportNumber());
        h.setPassportCountry(p.passportCountry());
        h.setPassportExpiry(p.passportExpiry());
        h.setItineraryJson(DuffelClient.MAPPER.writeValueAsString(segments));
        h.setConditionsOfCarriageUrl(DuffelOfferMapper.text(offer.path("owner"), "conditions_of_carriage_url"));
        h.setAirline(Optional.ofNullable(DuffelOfferMapper.text(offer.path("owner"), "name")).orElse(first.carrierName()));
        h.setFlightNumber(first.flightNumber());
        h.setDepartureAirport(first.departureAirport());
        h.setArrivalAirport(last.arrivalAirport());
        h.setDepartureTime(first.departureTime());
        h.setArrivalTime(last.arrivalTime());
        h.setInternational(DuffelOfferMapper.international(offer));
        h.setCurrency("TRY");
        h.setTotalAmount(tryTotal.add(seatsTry));
        h.setSupplierCurrency(t.supplierCurrency());
        h.setSupplierAmount(supplierTotal.add(seatsSupplier(seats)));
        storeSeats(h, seats);
        h.setCabin(DuffelOfferMapper.cabin(offer));
        if (!c.passengersOrEmpty().isEmpty()) storePassengers(h, passengers);
        h.setFxRate(t.fxRate());
        h.setFxDate(t.fxDate());
        h.setStatus(Status.HELD);
        h.setHoldExpiresAt(expires);
        if (orderId != null) dropPassports(h); // Duffel has it with the hold order
        try {
            return toHold(save(h));
        } catch (DataIntegrityViolationException e) {
            // a parallel call with the same key won; return its hold
            return holds.findByIdempotencyKey(c.idempotencyKey()).map(this::toHold).orElseThrow(() -> e);
        }
    }

    @Override
    public FlightHold getHold(UUID holdId) {
        return toHold(load(holdId));
    }

    public boolean owns(UUID holdId) {
        return holds.existsById(holdId);
    }

    // ---------- ticket (3.3) ----------

    @Override
    public FlightHold issueTicket(UUID holdId) {
        SupplierHold h = load(holdId);
        if (h.getStatus() == Status.CONFIRMED) return toHold(h);
        Instant now = clock.instant();
        boolean unknown = h.getStatus() == Status.TICKETING_UNKNOWN;
        if (h.getStatus() == Status.TICKETING_REVIEW) return toHold(h); // the admin settles it (D98)
        if (!unknown && (h.getStatus() != Status.HELD || h.getHoldExpiresAt().isBefore(now))) {
            throw new ConflictException("HOLD_EXPIRED", "Hold expired or cancelled");
        }
        if (unknown) {
            // fox 08.12: never retried blindly; the minute job settles it through offer_id (resolveUnknownTickets)
            Optional<JsonNode> done = existingTicketedOrder(h);
            if (done.isPresent()) return confirm(h, done.get(), h.getSupplierAmount());
            return toHold(h);
        }
        if (h.getTicketingStartedAt() == null) h.setTicketingStartedAt(now);

        // 1. supplier balance first: no ticket without the money (idempotent per hold)
        debitSupplier(h);

        // 2. order or payment at Duffel
        JsonNode order;
        BigDecimal paid;
        try {
            if (h.getDuffelOrderId() == null) {
                Optional<JsonNode> prior = duffel.findOrderByOffer(h.getDuffelOfferId());
                if (prior.isPresent()) {
                    order = prior.get();
                    paid = new BigDecimal(order.path("total_amount").asString());
                } else {
                    JsonNode offer = duffel.getOffer(h.getDuffelOfferId());
                    paid = checkedTotal(h, offer);
                    order = instantOrder(h, paid);
                    paid = paidFor(order, paid);
                }
            } else {
                order = duffel.getOrder(h.getDuffelOrderId());
                paid = checkedTotal(h, order);
                if (!isTicketed(order)) {
                    duffel.payOrder(h.getDuffelOrderId(), paid, h.getSupplierCurrency());
                    order = duffel.getOrder(h.getDuffelOrderId());
                }
            }
        } catch (DuffelApiException e) {
            if (e.outcomeUnknown()) {
                // the order may exist at Duffel: no refund, no credit; the job decides within 30 minutes
                h.setStatus(Status.TICKETING_UNKNOWN);
                h.setTicketingNotified(false);
                SupplierHold saved = save(h);
                log.warn("Duffel ticketing outcome unknown for hold {} (HTTP {}): the ticketing job looks the order up by offer id",
                        h.getId(), e.status());
                return toHold(saved);
            }
            creditSupplier(h);
            if (DuffelErrors.requestBooked(e)) lineage.markUsed(h.getDuffelOfferId());
            throw DuffelErrors.map(e, storedPassengers(h).stream().map(StoredPassenger::type).toList());
        } catch (ConflictException e) {
            creditSupplier(h);
            throw e;
        }
        lineage.markUsed(h.getDuffelOfferId()); // i2-4: the request is booked, its other offers are dead
        return confirm(h, order, paid);
    }

    /**
     * SEAT-MAP-CONTRACT.md 6.3: the instant order carries the seat services and pays fare + seats. When Duffel rejects
     * the order because of a service, it is tried once more without services (the seats are refused, the customer gets
     * the seat amount back). Other errors and a failed retry take today's ticketing failure path.
     */
    private JsonNode instantOrder(SupplierHold h, BigDecimal fare) {
        List<StoredSeat> seats = seats(h);
        List<DuffelClient.Passenger> passengers = duffelPassengers(h);
        if (seats.isEmpty()) {
            return duffel.createInstantOrder(h.getDuffelOfferId(), passengers, fare, h.getSupplierCurrency(), List.of());
        }
        // DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3: seats and bags with their quantities, paid as offer total + services
        List<DuffelClient.ServiceQuantity> services = seats.stream()
                .map(s -> new DuffelClient.ServiceQuantity(s.serviceId(), s.qty())).toList();
        try {
            return duffel.createInstantOrder(h.getDuffelOfferId(), passengers, fare.add(seatsSupplier(seats)),
                    h.getSupplierCurrency(), services);
        } catch (DuffelApiException e) {
            if (!seatRefusal(e)) throw e;
            log.warn("Duffel refused the services of hold {} [{}]: ordering once more without services", h.getId(), e.code());
            storeSeats(h, seats.stream().map(StoredSeat::refuse).toList());
            h.setSeatsRefused(true);
            return duffel.createInstantOrder(h.getDuffelOfferId(), passengers, fare, h.getSupplierCurrency(), List.of());
        }
    }

    /** A 4xx rejection that is not about the offer, the price, the schedule or our balance: the seat service is refused. */
    static boolean seatRefusal(DuffelApiException e) {
        if (e.outcomeUnknown() || e.unavailable()) return false;
        if (e.status() != 400 && e.status() != 422) return false;
        String code = e.code() == null ? "" : e.code().toLowerCase(java.util.Locale.ROOT);
        return !(code.startsWith("offer") || code.equals("not_found") || code.equals("price_changed")
                || code.equals("schedule_changed") || code.contains("balance"));
    }

    /** What the order actually cost at Duffel: fare + confirmed seats (supplier currency). */
    private static BigDecimal paidFor(JsonNode order, BigDecimal fare) {
        String total = DuffelOfferMapper.text(order, "total_amount");
        return total == null ? fare : new BigDecimal(total);
    }

    /**
     * Seats the order came back without are refused (SEAT-MAP-CONTRACT.md 6.3). A Duffel order lists its seat services
     * as services[] {type: seat, segment_ids, metadata.designator}. Returns the supplier amount of newly refused seats.
     */
    private BigDecimal markRefusedSeats(SupplierHold h, JsonNode order) {
        List<StoredSeat> seats = seats(h);
        if (seats.isEmpty()) return BigDecimal.ZERO;
        BigDecimal newly = BigDecimal.ZERO;
        List<StoredSeat> out = new ArrayList<>();
        for (StoredSeat s : seats) {
            if (!s.refused() && !orderHasSeat(order, s)) {
                newly = newly.add(s.supplierAmount());
                s = s.refuse();
            }
            out.add(s);
        }
        storeSeats(h, out);
        if (out.stream().anyMatch(StoredSeat::refused)) h.setSeatsRefused(true);
        return newly;
    }

    static boolean orderHasSeat(JsonNode order, StoredSeat seat) {
        if (seat.bag()) return orderHasBag(order, seat);
        for (JsonNode s : order.path("services")) {
            if (!"seat".equals(s.path("type").asString(""))) continue;
            if (!forPassenger(s, seat.passengerId())) continue;
            String designator = DuffelOfferMapper.text(s.path("metadata"), "designator");
            if (designator != null) {
                if (designator.equalsIgnoreCase(seat.designator())) {
                    if (seat.segmentId() == null || !s.path("segment_ids").isArray() || s.path("segment_ids").isEmpty()) {
                        return true;
                    }
                    for (JsonNode id : s.path("segment_ids")) {
                        if (seat.segmentId().equals(id.asString())) return true;
                    }
                }
                continue;
            }
            for (JsonNode id : s.path("segment_ids")) {
                if (seat.segmentId() != null && seat.segmentId().equals(id.asString())) return true;
            }
        }
        return false;
    }

    /** A service without passenger_ids, or a seat without a known passenger, matches any passenger. */
    private static boolean forPassenger(JsonNode service, String passengerId) {
        JsonNode ids = service.path("passenger_ids");
        if (passengerId == null || !ids.isArray() || ids.isEmpty()) return true;
        for (JsonNode id : ids) {
            if (passengerId.equals(id.asString())) return true;
        }
        return false;
    }

    /**
     * A booked bag is on the order when a baggage service of the same passenger covers the same segments with at least
     * the booked quantity (Duffel order services carry their own ids, not the offer's ase_ ids).
     */
    static boolean orderHasBag(JsonNode order, StoredSeat bag) {
        java.util.Set<String> wanted = new java.util.HashSet<>(bag.segmentIds() == null ? List.of() : bag.segmentIds());
        int found = 0;
        for (JsonNode s : order.path("services")) {
            if (!"baggage".equals(s.path("type").asString(""))) continue;
            if (!forPassenger(s, bag.passengerId())) continue;
            if (bag.serviceId() != null && bag.serviceId().equals(s.path("id").asString(""))) return true;
            String type = DuffelOfferMapper.text(s.path("metadata"), "type");
            if (type != null && bag.bagKind() != null
                    && !type.equalsIgnoreCase("CARRY_ON".equals(bag.bagKind()) ? "carry_on" : "checked")) continue;
            java.util.Set<String> segs = new java.util.HashSet<>();
            for (JsonNode id : s.path("segment_ids")) segs.add(id.asString());
            if (!wanted.isEmpty() && !segs.isEmpty() && !segs.equals(wanted)) continue;
            found += Math.max(1, s.path("quantity").asInt(1));
        }
        return found >= bag.qty();
    }

    /** TICKETING_UNKNOWN: an order made from the offer (or the paid hold order) settles the outcome. */
    private Optional<JsonNode> existingTicketedOrder(SupplierHold h) {
        try {
            Optional<JsonNode> order = h.getDuffelOrderId() != null
                    ? Optional.of(duffel.getOrder(h.getDuffelOrderId()))
                    : duffel.findOrderByOffer(h.getDuffelOfferId());
            return order.filter(DuffelFlightSupplier::isTicketed);
        } catch (DuffelApiException e) {
            throw DuffelErrors.map(e);
        }
    }

    /** Latest supplier total; above the held one is FARE_CHANGED, below is paid (the customer price stays). */
    private BigDecimal checkedTotal(SupplierHold h, JsonNode offerOrOrder) {
        BigDecimal latest = new BigDecimal(offerOrOrder.path("total_amount").asString());
        BigDecimal held = fareSupplierAmount(h);
        if (latest.compareTo(held) > 0) {
            BigDecimal newTry = TcmbFxService.toTry(latest, h.getFxRate(), bufferPercent);
            throw new ConflictException("FARE_CHANGED", "Fare changed to " + newTry + " TRY");
        }
        if (latest.compareTo(held) < 0) {
            log.info("Duffel price for hold {} fell from {} to {} {}; customer price unchanged", h.getId(),
                    held, latest, h.getSupplierCurrency());
        }
        return latest;
    }

    private FlightHold confirm(SupplierHold h, JsonNode order, BigDecimal paid) {
        BigDecimal refusedSupplier = markRefusedSeats(h, order);
        if (h.isSeatsRefused()) {
            paid = paidFor(order, paid);
            if (refusedSupplier.signum() > 0 || seats(h).stream().allMatch(StoredSeat::refused)) creditRefusedSeats(h);
        }
        List<String> tickets = ticketNumbers(order, storedPassengers(h));
        h.setDuffelOrderId(order.path("id").asString(h.getDuffelOrderId()));
        h.setPnr(order.path("booking_reference").asString(null));
        h.setTicketNumbers(tickets.isEmpty() ? null : String.join(",", tickets));
        String owner = DuffelOfferMapper.text(order.path("owner"), "name");
        if (owner != null) h.setAirline(owner);
        h.setSupplierPaidAmount(paid);
        h.setStatus(Status.CONFIRMED);
        dropPassports(h);
        return toHold(save(h));
    }

    /**
     * E-ticket numbers in passenger order (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3: one per passenger): a document is
     * matched to its passenger through passenger_ids; documents without a known passenger follow in Duffel's order.
     */
    static List<String> ticketNumbers(JsonNode order, List<StoredPassenger> passengers) {
        List<String> ids = passengers.stream().map(StoredPassenger::duffelPassengerId).toList();
        String[] byPassenger = new String[ids.size()];
        List<String> rest = new ArrayList<>();
        for (JsonNode d : order.path("documents")) {
            if (!"electronic_ticket".equals(d.path("type").asString())) continue;
            String number = d.path("unique_identifier").asString();
            int i = ids.indexOf(d.path("passenger_ids").path(0).asString(""));
            if (i >= 0 && byPassenger[i] == null) byPassenger[i] = number;
            else rest.add(number);
        }
        List<String> out = new ArrayList<>();
        for (String n : byPassenger) if (n != null) out.add(n);
        out.addAll(rest);
        return out;
    }

    static boolean isTicketed(JsonNode order) {
        return order.path("booking_reference").isString() && order.path("documents").isArray()
                && !order.path("documents").isEmpty();
    }

    /**
     * The ticket debit included the seats; refused seats are credited back to our Duffel ledger (idempotent key
     * duffel-seat-credit-{holdId}). A failure is logged for the admin: the ticket itself stands.
     */
    private void creditRefusedSeats(SupplierHold h) {
        BigDecimal amount = seats(h).stream().filter(StoredSeat::refused).map(StoredSeat::supplierAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (amount.signum() <= 0) return;
        try {
            ledger.credit(movement(h, amount, "duffel-seat-credit-" + h.getId()));
        } catch (RuntimeException e) {
            log.error("Supplier credit of refused seats failed for hold {} ({} {}, key duffel-seat-credit-{}): {}",
                    h.getId(), amount, h.getSupplierCurrency(), h.getId(), e.getClass().getSimpleName());
        }
    }

    private void debitSupplier(SupplierHold h) {
        try {
            ledger.payout(movement(h, h.getSupplierAmount(), "duffel-ticket-" + h.getId()));
        } catch (FeignException e) {
            if (e.status() == 422) {
                throw new BusinessRuleException("SUPPLIER_BALANCE_INSUFFICIENT", "Tedarikçi bakiyesi yetersiz.");
            }
            throw new ServiceUnavailableException("SUPPLIER_UNAVAILABLE", "Supplier ledger unavailable", e);
        }
    }

    /**
     * Credits the ticket debit back (idempotency key duffel-ticket-credit-{holdId}). A failure is not left to the admin:
     * the hold is marked pending and the ticketing job retries with the same key every run; ERROR is logged only once.
     */
    private void creditSupplier(SupplierHold h) {
        // a late ticket cancelled at Duffel (D98) is credited with Duffel's refund, and only when it goes to our balance
        boolean lateCancel = h.getRefundTo() != null;
        if (lateCancel && (!"balance".equals(h.getRefundTo()) || h.getRefundAmount() == null
                || h.getRefundAmount().signum() <= 0)) {
            return;
        }
        BigDecimal amount = lateCancel ? h.getRefundAmount() : h.getSupplierAmount();
        String currency = lateCancel ? h.getRefundCurrency() : h.getSupplierCurrency();
        String key = (lateCancel ? "duffel-late-cancel-credit-" : "duffel-ticket-credit-") + h.getId();
        try {
            ledger.credit(new SupplierLedgerClient.Movement(CODE, orderUuid(h), null, amount, currency, key));
        } catch (RuntimeException e) {
            if (!h.isSupplierCreditPending()) {
                log.error("Supplier credit back failed for hold {} ({} {}, key {}): retried every run: {}",
                        h.getId(), amount, currency, key, e.getClass().getSimpleName());
                h.setSupplierCreditPending(true);
                save(h);
            } else {
                log.warn("Supplier credit back for hold {} still failing, retried next run: {}", h.getId(),
                        e.getClass().getSimpleName());
            }
            return;
        }
        if (h.isSupplierCreditPending()) {
            h.setSupplierCreditPending(false);
            save(h);
            log.info("Pending supplier credit back for hold {} done", h.getId());
        }
    }

    private SupplierLedgerClient.Movement movement(SupplierHold h, BigDecimal amount, String key) {
        return new SupplierLedgerClient.Movement(CODE, orderUuid(h), null, amount, h.getSupplierCurrency(), key);
    }

    /** payment-service needs an order UUID; the correlation id is the Waylo order id. */
    private static UUID orderUuid(SupplierHold h) {
        try {
            return UUID.fromString(h.getOrderCorrelationId());
        } catch (RuntimeException e) {
            return h.getId();
        }
    }

    // ---------- release (3.4) ----------

    /** Unpaid order cancelled or expired: a Duffel hold order is cancelled (refund 0), a local hold just ends. */
    @Override
    public FlightHold cancel(UUID holdId) {
        SupplierHold h = load(holdId);
        if (h.getStatus() == Status.CANCELLED) return toHold(h);
        if (h.getStatus() == Status.CONFIRMED || h.getStatus() == Status.TICKETING_UNKNOWN
                || h.getStatus() == Status.TICKETING_REVIEW) {
            throw new ConflictException("CANCEL_NOT_AVAILABLE",
                    "A ticketed Duffel item is cancelled through the refund quote");
        }
        if (h.getDuffelOrderId() != null) {
            releaseHoldOrder(h);
        }
        h.setStatus(Status.CANCELLED);
        dropPassports(h);
        return toHold(save(h));
    }

    private void releaseHoldOrder(SupplierHold h) {
        try {
            JsonNode quote = duffel.createCancellation(h.getDuffelOrderId());
            duffel.confirmCancellation(quote.path("id").asString());
        } catch (DuffelApiException e) {
            if (e.unavailable()) throw DuffelErrors.map(e);
            // already cancelled or expired at Duffel: nothing left to release
            log.info("Duffel hold order of hold {} not cancellable ({}), treated as released", h.getId(), e.code());
        }
    }

    // ---------- late ticketing outcome (fox 08.12) ----------

    static final Duration TICKETING_GIVE_UP = Duration.ofMinutes(30);

    /**
     * Minute job for TICKETING_UNKNOWN holds. A Duffel hold order is read by its id (paid with e-tickets: CONFIRMED;
     * paid without documents: wait up to 30 minutes; unpaid: paid again at most twice, then FAILED at once with the hold
     * order cancelled and the supplier balance credited back). An instant order is looked up by offer id; none after 30
     * minutes fails it. package-booking is told either way (it refunds and mails) and the call is repeated until it
     * succeeds. Pending supplier credits are retried. Never a blind second order.
     */
    public int resolveUnknownTickets() {
        Instant now = clock.instant();
        int n = 0;
        for (SupplierHold h : holds.findByStatus(Status.TICKETING_UNKNOWN)) {
            try {
                if (h.getDuffelOrderId() != null) {
                    if (resolveHoldOrder(h, now)) n++;
                    continue;
                }
                Optional<JsonNode> done = existingTicketedOrder(h);
                if (done.isPresent()) {
                    confirm(h, done.get(), h.getSupplierAmount());
                    n++;
                } else if (pastGiveUp(h, now)) {
                    fail(h, "SUPPLIER_UNAVAILABLE");
                    log.warn("Duffel ticketing of hold {} failed: no order 30 minutes after the first try", h.getId());
                    n++;
                }
            } catch (RuntimeException e) {
                Throwable root = e;
                while (root.getCause() != null && root.getCause() != root) {
                    root = root.getCause();
                }
                log.warn("Ticketing check of hold {} failed, retried next run: {}: {} (root cause {}: {})", h.getId(),
                        e.getClass().getSimpleName(), e.getMessage(), root.getClass().getSimpleName(), root.getMessage());
            }
        }
        notifyOutcomes();
        return n;
    }

    /** Tells package-booking every unreported CONFIRMED/FAILED outcome and retries pending supplier credits. */
    private void notifyOutcomes() {
        for (SupplierHold h : holds.findByTicketingNotifiedFalse()) {
            if (h.getStatus() != Status.CONFIRMED && h.getStatus() != Status.FAILED) continue;
            try {
                packageTicketing.report(h.getId(), new PackageTicketingClient.Outcome(h.getStatus().name(), h.getPnr(),
                        h.getTicketNumbers(), h.getAirline(), h.getTicketingFailureCode(), refusedSeatsTry(h)));
                h.setTicketingNotified(true);
                save(h);
            } catch (RuntimeException e) {
                log.warn("Telling package-booking the ticketing outcome of hold {} failed, retried next run", h.getId());
            }
        }
        for (SupplierHold h : holds.findBySupplierCreditPendingTrue()) {
            creditSupplier(h);
        }
    }

    static final int MAX_PAY_RETRIES = 2;
    static final Duration LATE_CHECK_EVERY = Duration.ofHours(1);
    static final Duration LATE_TICKET_CANCEL = Duration.ofHours(24);
    static final String LATE_TICKET_LABEL = "Bilet gecikiyor";
    static final String REVIEW_LABEL = "Duffel'de elle kontrol gerekli";

    /**
     * Paid at Duffel, no e-ticket yet (fox D98): never failed early, the airline may still ticket. 30 minutes: admin
     * warning, then hourly checks; 24 hours: cancelled at Duffel ({@link #cancelLateTicket}). The customer keeps the
     * "Biletiniz kesiliyor" text.
     */
    private boolean lateTicket(SupplierHold h, JsonNode order, Instant now) {
        Instant started = h.getTicketingStartedAt() == null ? now : h.getTicketingStartedAt();
        if (started.plus(TICKETING_GIVE_UP).isAfter(now)) return false;
        if (!started.plus(LATE_TICKET_CANCEL).isAfter(now)) {
            return cancelLateTicket(h, order);
        }
        if (h.getTicketingLateWarnedAt() == null) {
            h.setTicketingLateWarnedAt(now);
            log.warn("{}: hold {} is paid at Duffel but has no e-ticket 30 minutes after the first try; checked hourly, "
                    + "cancelled at Duffel after 24 hours", LATE_TICKET_LABEL, h.getId());
        }
        h.setTicketingCheckedAt(now);
        save(h);
        return false;
    }

    /**
     * Cancels a paid hold order without e-tickets at Duffel. Done: FAILED, the supplier credited with Duffel's refund
     * (refund_to=balance), package-booking refunds the customer in full and mails. Not cancellable or an error:
     * TICKETING_REVIEW for the admin, no automatic customer refund. Returns true when the hold reached FAILED.
     */
    private boolean cancelLateTicket(SupplierHold h, JsonNode order) {
        if (isTicketed(order)) {
            confirm(h, order, h.getSupplierAmount());
            return true;
        }
        JsonNode confirmed;
        try {
            if (!hasAction(order, "cancel")) {
                return review(h, "no cancel action at Duffel");
            }
            JsonNode quote = duffel.createCancellation(h.getDuffelOrderId());
            confirmed = duffel.confirmCancellation(quote.path("id").asString());
            if (DuffelOfferMapper.text(confirmed, "refund_amount") == null) confirmed = quote;
        } catch (DuffelApiException e) {
            return review(h, "Duffel cancellation failed (HTTP " + e.status() + ")");
        }
        h.setRefundAmount(new BigDecimal(confirmed.path("refund_amount").asString("0")));
        h.setRefundCurrency(confirmed.path("refund_currency").asString(h.getSupplierCurrency()));
        h.setRefundTo(confirmed.path("refund_to").asString(null));
        fail(h, "SUPPLIER_UNAVAILABLE");
        log.warn("Hold {} had no e-ticket 24 hours after payment: cancelled at Duffel, customer refunded", h.getId());
        return true;
    }

    private boolean review(SupplierHold h, String why) {
        h.setStatus(Status.TICKETING_REVIEW);
        if (h.getTicketingLateWarnedAt() == null) h.setTicketingLateWarnedAt(clock.instant());
        save(h);
        log.warn("{}: hold {} paid without e-ticket could not be cancelled at Duffel ({}); no automatic refund",
                REVIEW_LABEL, h.getId(), why);
        return false;
    }

    /** Admin list: late tickets and holds in review, oldest first. */
    public List<LateTicket> lateTickets() {
        return holds.findByTicketingLateWarnedAtNotNullAndStatusInOrderByTicketingStartedAtAsc(
                        List.of(Status.TICKETING_UNKNOWN, Status.TICKETING_REVIEW)).stream()
                .map(h -> new LateTicket(h.getId(), h.getOrderCorrelationId(), h.getDuffelOrderId(), h.getPnr(),
                        h.getAirline(), h.getFlightNumber(), h.getDepartureTime(), h.getStatus().name(),
                        h.getStatus() == Status.TICKETING_REVIEW ? REVIEW_LABEL : LATE_TICKET_LABEL,
                        h.getTicketingStartedAt(), h.getTicketingCheckedAt()))
                .toList();
    }

    public record LateTicket(UUID holdId, String orderId, String duffelOrderId, String pnr, String airline,
                             String flightNumber, Instant departureTime, String status, String label,
                             Instant ticketingStartedAt, Instant lastCheckedAt) {}

    /** Admin "Duffel'de iptal et": the 24-hour path at once for a late or in-review hold order. */
    public FlightHold cancelAtDuffel(UUID holdId) {
        SupplierHold h = load(holdId);
        if ((h.getStatus() != Status.TICKETING_UNKNOWN && h.getStatus() != Status.TICKETING_REVIEW)
                || h.getDuffelOrderId() == null) {
            throw new ConflictException("CANCEL_NOT_AVAILABLE", "Only a paid Duffel hold order without e-tickets is cancelled here");
        }
        JsonNode order = readOrder(h);
        if (paidAt(order) == null) {
            throw new ConflictException("CANCEL_NOT_AVAILABLE", "The Duffel order is not paid; the ticketing job settles it");
        }
        cancelLateTicket(h, order);
        notifyOutcomes();
        return toHold(load(holdId));
    }

    private boolean pastGiveUp(SupplierHold h, Instant now) {
        return h.getTicketingStartedAt() == null || !h.getTicketingStartedAt().plus(TICKETING_GIVE_UP).isAfter(now);
    }

    /** One run for a TICKETING_UNKNOWN Duffel hold order; true when the hold reached CONFIRMED or FAILED. */
    private boolean resolveHoldOrder(SupplierHold h, Instant now) {
        if (h.getTicketingLateWarnedAt() != null && h.getTicketingCheckedAt() != null
                && h.getTicketingCheckedAt().plus(LATE_CHECK_EVERY).isAfter(now)) {
            return false; // late ticket: checked hourly (D98)
        }
        JsonNode order = readOrder(h);
        boolean cancelledAtDuffel = DuffelOfferMapper.text(order, "cancelled_at") != null;
        if (paidAt(order) != null) {
            if (isTicketed(order)) {
                confirm(h, order, h.getSupplierAmount());
                return true;
            }
            if (cancelledAtDuffel) return review(h, "paid order cancelled at Duffel without e-tickets");
            return lateTicket(h, order, now);
        }
        if (cancelledAtDuffel) {
            // unpaid and cancelled at Duffel (our release, expiry or the airline): it can never be ticketed
            fail(h, "SUPPLIER_UNAVAILABLE");
            log.warn("Duffel hold order of hold {} is cancelled and was never paid: hold FAILED, customer refunded", h.getId());
            return true;
        }
        if (!order.path("payment_status").path("awaiting_payment").asBoolean(false)) {
            return false; // neither paid nor awaiting payment: Duffel has not settled it yet
        }
        // not paid at Duffel: our payment did not happen
        if (h.getTicketPayAttempts() < MAX_PAY_RETRIES) {
            h.setTicketPayAttempts(h.getTicketPayAttempts() + 1);
            save(h);
            try {
                BigDecimal amount = checkedTotal(h, order);
                duffel.payOrder(h.getDuffelOrderId(), amount, h.getSupplierCurrency());
                JsonNode after = readOrder(h);
                if (isTicketed(after)) {
                    confirm(h, after, amount);
                    return true;
                }
                return false; // paid: documents come later
            } catch (ConflictException e) {
                return failUnpaidHoldOrder(h, "FARE_CHANGED");
            } catch (DuffelApiException e) {
                log.warn("Duffel payment retry {} of hold {} failed (HTTP {})", h.getTicketPayAttempts(), h.getId(), e.status());
                if (h.getTicketPayAttempts() < MAX_PAY_RETRIES) return false;
            }
        }
        return failUnpaidHoldOrder(h, "SUPPLIER_UNAVAILABLE");
    }

    /** Retries used up: the hold order is cancelled at Duffel and the hold FAILED (package-booking refunds and mails). */
    private boolean failUnpaidHoldOrder(SupplierHold h, String code) {
        if (paidAt(readOrder(h)) != null) return false; // a retry did go through after all: wait for the documents
        releaseHoldOrder(h);
        fail(h, code);
        log.warn("Duffel hold order of hold {} could not be paid: cancelled at Duffel, hold FAILED ({})", h.getId(), code);
        return true;
    }

    private void fail(SupplierHold h, String code) {
        h.setStatus(Status.FAILED);
        h.setTicketingFailureCode(code);
        h.setTicketingNotified(false);
        dropPassports(h);
        save(h);
        creditSupplier(h);
    }

    /**
     * The only way this class writes a hold: the job runs outside a transaction, so the detached object gets the saved
     * version back and can be saved again (fox verify103: a stale second save threw ObjectOptimisticLockingFailure).
     */
    private SupplierHold save(SupplierHold h) {
        SupplierHold saved = holds.saveAndFlush(h);
        if (saved != null && saved != h) h.syncFrom(saved);
        return h;
    }

    private JsonNode readOrder(SupplierHold h) {
        try {
            return duffel.getOrder(h.getDuffelOrderId());
        } catch (DuffelApiException e) {
            throw DuffelErrors.map(e);
        }
    }

    private static String paidAt(JsonNode order) {
        return DuffelOfferMapper.text(order.path("payment_status"), "paid_at");
    }

    /** Scheduler: expired HELD holds end; their Duffel hold orders are released. */
    public int expireHolds() {
        int n = 0;
        for (SupplierHold h : holds.findByStatusAndHoldExpiresAtBefore(Status.HELD, clock.instant())) {
            try {
                if (h.getDuffelOrderId() != null) releaseHoldOrder(h);
                h.setStatus(Status.EXPIRED);
                dropPassports(h);
                save(h);
                n++;
            } catch (RuntimeException e) {
                log.warn("Expiring Duffel hold {} failed, retried next run: {}", h.getId(), e.getMessage());
            }
        }
        return n;
    }

    // ---------- customer cancel (3.5) ----------

    /** HELD: nothing paid to Duffel, full amount. CONFIRMED: a fresh Duffel cancellation quote. */
    @Override
    public RefundQuote refundQuote(UUID holdId) {
        SupplierHold h = load(holdId);
        if (h.getStatus() == Status.HELD) {
            return new RefundQuote(h.getId(), "TRY", h.getTotalAmount(), BigDecimal.ZERO.setScale(2),
                    "DUFFEL_NOT_TICKETED");
        }
        if (h.getStatus() != Status.CONFIRMED) {
            throw new ConflictException("CANCEL_NOT_AVAILABLE", CANCEL_NOT_AVAILABLE_TEXT);
        }
        JsonNode quote;
        try {
            JsonNode order = duffel.getOrder(h.getDuffelOrderId());
            if (!hasAction(order, "cancel")) {
                throw new ConflictException("CANCEL_NOT_AVAILABLE", CANCEL_NOT_AVAILABLE_TEXT);
            }
            quote = duffel.createCancellation(h.getDuffelOrderId());
        } catch (DuffelApiException e) {
            if (!e.unavailable()) throw new ConflictException("CANCEL_NOT_AVAILABLE", CANCEL_NOT_AVAILABLE_TEXT);
            throw DuffelErrors.map(e);
        }
        BigDecimal supplierRefund = new BigDecimal(quote.path("refund_amount").asString("0"));
        String refundTo = quote.path("refund_to").asString();
        h.setRefundQuoteId(quote.path("id").asString());
        h.setRefundAmount(supplierRefund);
        h.setRefundCurrency(quote.path("refund_currency").asString(h.getSupplierCurrency()));
        h.setRefundTo(refundTo);
        h.setRefundTry(refundTry(paidTry(h), supplierRefund, paidSupplierAmount(h), refundTo));
        String expires = DuffelOfferMapper.text(quote, "expires_at");
        h.setRefundQuoteExpiresAt(expires == null ? null : Instant.parse(expires));
        return toQuote(save(h));
    }

    /**
     * Confirms exactly the newest quote; an expired or replaced one is REFUND_QUOTE_EXPIRED. Repeating the call for
     * the confirmed quote returns it again (and retries the supplier credit, which is idempotent).
     */
    public RefundQuote confirmRefund(UUID holdId, String quoteId) {
        SupplierHold h = load(holdId);
        if (quoteId == null || !quoteId.equals(h.getRefundQuoteId())) {
            throw new ConflictException("REFUND_QUOTE_EXPIRED", QUOTE_EXPIRED_TEXT);
        }
        if (h.getStatus() == Status.CANCELLED) {
            creditRefund(h);
            return toQuote(h);
        }
        if (h.getStatus() != Status.CONFIRMED) {
            throw new ConflictException("CANCEL_NOT_AVAILABLE", CANCEL_NOT_AVAILABLE_TEXT);
        }
        if (h.getRefundQuoteExpiresAt() != null && !h.getRefundQuoteExpiresAt().isAfter(clock.instant())) {
            throw new ConflictException("REFUND_QUOTE_EXPIRED", QUOTE_EXPIRED_TEXT);
        }
        try {
            duffel.confirmCancellation(quoteId);
        } catch (DuffelApiException e) {
            if (e.unavailable()) throw DuffelErrors.map(e);
            throw new ConflictException("REFUND_QUOTE_EXPIRED", QUOTE_EXPIRED_TEXT);
        }
        h.setStatus(Status.CANCELLED);
        SupplierHold saved = save(h);
        creditRefund(saved);
        return toQuote(saved);
    }

    /** refund_to balance: the supplier refund goes back to our Duffel ledger (idempotent per hold). */
    private void creditRefund(SupplierHold h) {
        if (!"balance".equals(h.getRefundTo()) || h.getRefundAmount() == null || h.getRefundAmount().signum() <= 0) {
            return;
        }
        try {
            ledger.credit(new SupplierLedgerClient.Movement(CODE, orderUuid(h), null, h.getRefundAmount(),
                    h.getRefundCurrency(), "duffel-refund-credit-" + h.getId()));
        } catch (FeignException e) {
            throw new ServiceUnavailableException("SUPPLIER_UNAVAILABLE", "Supplier ledger unavailable", e);
        }
    }

    /**
     * refundTry = paid TRY x supplier refund / paid supplier amount, rounded DOWN to kuruş (the sale's rate, so FX
     * moves never change a refund); airline credits give 0.
     */
    static BigDecimal refundTry(BigDecimal paidTry, BigDecimal supplierRefund, BigDecimal paidSupplier, String refundTo) {
        if (AIRLINE_CREDITS.equals(refundTo) || paidSupplier == null || paidSupplier.signum() <= 0) {
            return BigDecimal.ZERO.setScale(2);
        }
        BigDecimal r = paidTry.multiply(supplierRefund).divide(paidSupplier, 2, RoundingMode.DOWN);
        return r.min(paidTry).max(BigDecimal.ZERO.setScale(2));
    }

    /** TRY hold price of the seats the airline refused on a CONFIRMED hold; null when none (SEAT-MAP-CONTRACT.md 6.3). */
    static BigDecimal refusedSeatsTry(SupplierHold h) {
        if (h.getStatus() != Status.CONFIRMED || !h.isSeatsRefused()) return null;
        BigDecimal refused = seats(h).stream().filter(StoredSeat::refused).map(StoredSeat::tryAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return refused.signum() > 0 ? refused : null;
    }

    /** What the customer paid for the ticket in TRY: the hold total minus refused seats (refunded at ticketing). */
    static BigDecimal paidTry(SupplierHold h) {
        BigDecimal refused = seats(h).stream().filter(StoredSeat::refused).map(StoredSeat::tryAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return h.getTotalAmount().subtract(refused);
    }

    private static BigDecimal paidSupplierAmount(SupplierHold h) {
        return h.getSupplierPaidAmount() != null ? h.getSupplierPaidAmount() : h.getSupplierAmount();
    }

    private static boolean hasAction(JsonNode order, String action) {
        for (JsonNode a : order.path("available_actions")) {
            if (action.equals(a.asString())) return true;
        }
        return false;
    }

    private RefundQuote toQuote(SupplierHold h) {
        String rule = AIRLINE_CREDITS.equals(h.getRefundTo()) ? AIRLINE_CREDITS_TEXT : "Havayolunun ücret kuralları geçerlidir";
        return new RefundQuote(h.getId(), "TRY", h.getRefundTry(), h.getRefundAmount(), rule, h.getRefundQuoteId(),
                h.getRefundTo(), h.getRefundQuoteExpiresAt(), h.getRefundCurrency());
    }

    // ---------- PaidSupplierAdapter ----------

    /** Our DUFFEL ledger balance lives in payment-service (admin endpoint); there is no internal read yet. */
    @Override
    public BigDecimal supplierBalance() {
        throw new UnsupportedOperationException("Read the DUFFEL balance from payment-service /api/admin/supplier-accounts");
    }

    @Override
    public String supplierOrderRef(UUID holdId) {
        return load(holdId).getDuffelOrderId();
    }

    // ---------- helpers ----------

    private SupplierHold load(UUID id) {
        return holds.findById(id).orElseThrow(() -> new ResourceNotFoundException("Flight hold " + id + " not found"));
    }

    private static DuffelClient.Passenger passenger(String id, PassengerRules.Validated p) {
        return new DuffelClient.Passenger(id, p.title(), p.gender(), p.givenName(), p.familyName(), p.bornOn(),
                p.email(), p.phone(), p.passportNumber(), p.passportCountry(), p.passportExpiry());
    }

    private static DuffelClient.Passenger passenger(SupplierHold h) {
        return new DuffelClient.Passenger(h.getDuffelPassengerId(), h.getPassengerTitle(), h.getPassengerGender(),
                h.getPassengerGivenName(), h.getPassengerFamilyName(), h.getPassengerBornOn(), h.getPassengerEmail(),
                h.getPassengerPhone(), h.getPassportNumber(), h.getPassportCountry(), h.getPassportExpiry());
    }

    FlightHold toHold(SupplierHold h) {
        List<Segment> segments = DuffelClient.MAPPER.readValue(h.getItineraryJson(), new TypeReference<List<Segment>>() {});
        BigDecimal net = h.getSupplierAmount().multiply(h.getFxRate()).setScale(2, RoundingMode.UP);
        // TICKETING_REVIEW is internal (admin); callers keep seeing the unknown outcome ("Biletiniz kesiliyor")
        String status = h.getStatus() == Status.TICKETING_REVIEW ? Status.TICKETING_UNKNOWN.name() : h.getStatus().name();
        List<StoredSeat> services = seats(h);
        List<StoredSeat> stored = services.stream().filter(s -> !s.bag()).toList();
        List<StoredSeat> bagLines = services.stream().filter(StoredSeat::bag).toList();
        List<HeldSeat> heldSeats = stored.stream().map(s -> new HeldSeat(s.segmentIndex(), s.flightNumber(),
                s.designator(), s.tryAmount(), s.refused(), s.pax())).toList();
        String seatNumber = stored.isEmpty() ? null
                : String.join(SEAT_SEPARATOR, stored.stream().map(StoredSeat::designator).toList());
        BigDecimal seatsAmount = stored.isEmpty() ? null
                : stored.stream().map(StoredSeat::tryAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal seatsRefund = h.isSeatsRefused()
                ? services.stream().filter(StoredSeat::refused).map(StoredSeat::tryAmount).reduce(BigDecimal.ZERO, BigDecimal::add)
                : null;
        List<HeldBag> heldBags = bagLines.stream().map(b -> new HeldBag(b.serviceId(), b.pax(), b.segmentIndexes(),
                b.bagKind(), b.maxWeightKg(), b.qty(),
                b.tryAmount().divide(BigDecimal.valueOf(b.qty()), 2, RoundingMode.HALF_UP), b.tryAmount(), b.refused()))
                .toList();
        BigDecimal bagsAmount = bagLines.isEmpty() ? null
                : bagLines.stream().map(StoredSeat::tryAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        List<StoredPassenger> pax = storedPassengers(h);
        List<String> tickets = h.getTicketNumbers() == null ? List.of() : List.of(h.getTicketNumbers().split(","));
        List<HeldPassenger> heldPassengers = new ArrayList<>();
        for (int i = 0; i < pax.size(); i++) {
            heldPassengers.add(new HeldPassenger(i, pax.get(i).givenName(), pax.get(i).familyName(),
                    i < tickets.size() && pax.size() > 1 ? tickets.get(i).trim()
                            : (pax.size() == 1 ? h.getTicketNumbers() : null),
                    pax.get(i).typeOrAdult(), pax.get(i).infantOf()));
        }
        int adultCount = (int) Math.max(1, pax.stream().filter(x -> PassengerTypes.ADULT.equals(x.typeOrAdult())).count());
        return new FlightHold(h.getId(), CODE, h.getFlightNumber(), h.getAirline(), h.getDepartureAirport(),
                h.getArrivalAirport(), h.getDepartureTime(), h.getArrivalTime(),
                h.getCabin() == null ? "ECONOMY" : h.getCabin(), seatNumber,
                h.getPassengerGivenName(), h.getPassengerFamilyName(), h.getCurrency(), h.getTotalAmount(), net,
                status, h.getHoldExpiresAt(), h.getPnr(), h.getTicketNumbers(),
                h.getPassportLast3() == null ? null : "PASSPORT",
                h.getPassportLast3() == null ? null : "***" + h.getPassportLast3(), h.getPassportCountry(),
                h.getSupplierCurrency(), h.getSupplierAmount(),
                h.getFxRate(), h.isInternational(), segments, h.getConditionsOfCarriageUrl(), duffel.testMode(),
                heldSeats.isEmpty() ? null : heldSeats, seatsAmount, services.isEmpty() ? null : h.isSeatsRefused(),
                seatsRefund, heldPassengers, heldBags.isEmpty() ? null : heldBags, bagsAmount, adultCount, seatsRefund);
    }

    private static Instant min(Instant a, Instant b) { return a.isBefore(b) ? a : b; }
}
