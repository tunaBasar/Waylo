package com.waylo.packagebookingservice.tripideas;

import com.waylo.packagebookingservice.client.TripBusClient;
import com.waylo.packagebookingservice.client.TripFlightClient;
import com.waylo.packagebookingservice.client.TripStaysClient;
import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.service.PricingApplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * TRIP-BUDGET-CONTRACT (D141): "my dates, my budget, no matter where". Exactly three calls in parallel (hotel stays per
 * city, own bus trips, own flights), each with a 2 s limit; an answer that fails is listed in {@code missing} and its
 * lines fall back to "yol hariç". Without hotels there is no list (503 TRIP_IDEAS_UNAVAILABLE). Cached 5 minutes in
 * Redis by all inputs; the cart always reprices.
 */
@Service
public class TripIdeaService {

    static final Duration TIMEOUT = Duration.ofSeconds(2);
    static final Duration CACHE = Duration.ofMinutes(5);
    private static final Logger log = LoggerFactory.getLogger(TripIdeaService.class);
    private static final JsonMapper JSON = JsonMapper.builder().findAndAddModules().build();

    private final TripStaysClient stays;
    private final TripBusClient bus;
    private final TripFlightClient flights;
    private final PricingApplier pricing;
    private final StringRedisTemplate redis;
    private final Clock clock;
    private final ExecutorService pool = Executors.newFixedThreadPool(6);

    public TripIdeaService(TripStaysClient stays, TripBusClient bus, TripFlightClient flights, PricingApplier pricing,
                           StringRedisTemplate redis, Clock clock) {
        this.stays = stays;
        this.bus = bus;
        this.flights = flights;
        this.pricing = pricing;
        this.redis = redis;
        this.clock = clock;
    }

    public TripIdeas.Answer ideas(String origin, LocalDate checkIn, LocalDate checkOut, int adults, List<Integer> childrenAges,
                                  BigDecimal budget) {
        List<Integer> ages = childrenAges == null ? List.of() : List.copyOf(childrenAges);
        TripIdeas.Party party = new TripIdeas.Party(adults, ages);
        String bad = TripIdeas.invalid(LocalDate.now(clock.withZone(ZoneId.of("Europe/Istanbul"))), checkIn, checkOut, party, origin);
        if (bad != null) throw new TripIdeaException(400, "TRIP_IDEAS_INVALID", bad + " is out of range");
        if (budget != null && budget.signum() < 0) throw new TripIdeaException(400, "TRIP_IDEAS_INVALID", "budget is out of range");
        String key = "trip-ideas:" + TripIdeas.fold(origin) + "|" + checkIn + "|" + checkOut + "|" + adults + "|" + ages + "|" + budget;
        TripIdeas.Answer cached = readCache(key);
        if (cached != null) return cached;

        String in = checkIn.toString();
        String out = checkOut.toString();
        CompletableFuture<List<TripStaysClient.CityStay>> s = call(() -> stays.cheapestStays(in, out, adults, ages.isEmpty() ? null : ages));
        CompletableFuture<List<TripBusClient.CityTrips>> b = call(() -> bus.cheapest(origin.trim(), in, out, party.busSeats()));
        CompletableFuture<List<TripFlightClient.CityFares>> f = call(() -> flights.cheapest(origin.trim(), in, out, adults, party.flightChildren()));
        CompletableFuture<BigDecimal> fee = CompletableFuture.supplyAsync(pricing::flightServiceFee, pool)
                .orTimeout(TIMEOUT.toMillis(), TimeUnit.MILLISECONDS);
        List<TripStaysClient.CityStay> stayList = join(s, "HOTEL");
        if (stayList == null) throw new TripIdeaException(503, "TRIP_IDEAS_UNAVAILABLE", "Hotels are not available right now");
        List<String> missing = new ArrayList<>();
        List<TripBusClient.CityTrips> busList = join(b, "BUS");
        if (busList == null) missing.add("BUS");
        List<TripFlightClient.CityFares> flightList = join(f, "FLIGHT");
        BigDecimal perLeg = null;
        boolean feeKnown = true;
        try {
            perLeg = fee.join();
        } catch (RuntimeException e) {
            feeKnown = false; // without the fee no flight total may be shown: it would be below the cart
        }
        if (flightList == null || !feeKnown) {
            missing.add("FLIGHT");
            flightList = null;
        }
        TripIdeas.Answer answer = new TripIdeas.Answer(TripIdeas.merge(origin, stayList, busList, flightList, party, perLeg, budget),
                missing, Instant.now(clock));
        if (missing.isEmpty()) writeCache(key, answer); // a partial answer is not kept: the next try may be complete
        return answer;
    }

    private <T> CompletableFuture<List<T>> call(Supplier<ApiResponse<List<T>>> c) {
        return CompletableFuture.supplyAsync(() -> {
            ApiResponse<List<T>> r = c.get();
            return r == null || r.data() == null ? List.<T>of() : r.data();
        }, pool).orTimeout(TIMEOUT.toMillis(), TimeUnit.MILLISECONDS);
    }

    private static <T> List<T> join(CompletableFuture<List<T>> f, String what) {
        try {
            return f.join();
        } catch (RuntimeException e) {
            log.warn("Trip ideas: {} did not answer ({})", what, e.getClass().getSimpleName());
            return null;
        }
    }

    private TripIdeas.Answer readCache(String key) {
        try {
            String v = redis.opsForValue().get(key);
            return v == null ? null : JSON.readValue(v, TripIdeas.Answer.class);
        } catch (RuntimeException e) {
            return null; // the cache is a help, never a failure
        }
    }

    private void writeCache(String key, TripIdeas.Answer a) {
        try {
            redis.opsForValue().set(key, JSON.writeValueAsString(a), CACHE);
        } catch (RuntimeException e) {
            log.debug("Trip ideas cache write failed");
        }
    }
}
