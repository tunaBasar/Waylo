package com.waylo.hotelservice.discovery;

import com.waylo.hotelservice.amenity.AmenityMatch;
import com.waylo.hotelservice.discovery.DiscoveryDtos.CalendarDay;
import com.waylo.hotelservice.discovery.DiscoveryDtos.DiscoveryPage;
import com.waylo.hotelservice.discovery.DiscoveryDtos.HotelDiscoveryItem;
import com.waylo.hotelservice.discovery.DiscoveryDtos.Money;
import com.waylo.hotelservice.dto.HotelResponse;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.exception.RoomsExceedAdultsException;
import com.waylo.hotelservice.media.HotelMediaService;
import com.waylo.hotelservice.service.HotelService;
import com.waylo.hotelservice.service.OccupancyRateResolver;
import com.waylo.hotelservice.service.ReviewService;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Guided trip planner backend: which hotels of a city have a bookable night soon (discover) and
 * which nights of one hotel are bookable at what price (calendar). A night is bookable at price P
 * exactly when AvailabilityService for that 1-night stay returns an offer whose cheapest total is P
 * (see OneNightPricer). Pricing inputs for all candidate hotels are loaded in four queries.
 */
@Service
public class HotelDiscoveryService {

    static final ZoneId ZONE = ZoneId.of("Europe/Istanbul");

    private final HotelService hotelService;
    private final HotelDiscoveryRepository repository;
    private final OccupancyRateResolver resolver;
    private final ReviewService reviewService;
    private final HotelMediaService mediaService;
    private final Clock clock;

    public HotelDiscoveryService(HotelService hotelService, HotelDiscoveryRepository repository,
                                 OccupancyRateResolver resolver, ReviewService reviewService,
                                 HotelMediaService mediaService, Clock clock) {
        this.hotelService = hotelService;
        this.repository = repository;
        this.resolver = resolver;
        this.reviewService = reviewService;
        this.mediaService = mediaService;
        this.clock = clock;
    }

    public DiscoveryPage discover(String city, Integer adultsParam, LocalDate fromParam, Integer daysParam,
                                  Integer pageParam, Integer sizeParam, String sortParam, Integer minStars) {
        return discover(city, adultsParam, fromParam, daysParam, pageParam, sizeParam, sortParam, minStars, null);
    }

    /** maxPrice is the raw query value: parsed here so a bad number maps to 400 INVALID_PRICE. */
    public DiscoveryPage discover(String city, Integer adultsParam, LocalDate fromParam, Integer daysParam,
                                  Integer pageParam, Integer sizeParam, String sortParam, Integer minStars,
                                  String maxPriceParam) {
        return discover(city, adultsParam, fromParam, daysParam, pageParam, sizeParam, sortParam, minStars, maxPriceParam, null);
    }

    /**
     * childrenAges (D115 family plans): up to 10 children aged 0..17, else 400 INVALID_GUESTS. Rooms must fit the
     * children and are priced for adults + children, the same way the calendar and availability do.
     */
    public DiscoveryPage discover(String city, Integer adultsParam, LocalDate fromParam, Integer daysParam,
                                  Integer pageParam, Integer sizeParam, String sortParam, Integer minStars,
                                  String maxPriceParam, List<Integer> childrenAges) {
        return discover(city, adultsParam, fromParam, daysParam, pageParam, sizeParam, sortParam, minStars,
                maxPriceParam, childrenAges, null);
    }

    /** PERSONA-FIXES 13.4: rooms (1..10, default 1) with the same group rule as availability and the calendar. */
    public DiscoveryPage discover(String city, Integer adultsParam, LocalDate fromParam, Integer daysParam,
                                  Integer pageParam, Integer sizeParam, String sortParam, Integer minStars,
                                  String maxPriceParam, List<Integer> childrenAges, Integer roomsParam) {
        return discover(city, adultsParam, fromParam, daysParam, pageParam, sizeParam, sortParam, minStars,
                maxPriceParam, childrenAges, roomsParam, null);
    }

    /**
     * D123 5.4: amenities (null = no filter) keeps only hotels that have all chosen codes; with a room level code
     * only room types that have them are priced, so the shown price belongs to a matching room.
     */
    public DiscoveryPage discover(String city, Integer adultsParam, LocalDate fromParam, Integer daysParam,
                                  Integer pageParam, Integer sizeParam, String sortParam, Integer minStars,
                                  String maxPriceParam, List<Integer> childrenAges, Integer roomsParam,
                                  AmenityMatch amenities) {
        int rooms = roomsParam == null ? 1 : roomsParam;
        if (rooms < 1 || rooms > 10) {
            throw new DiscoveryValidationException("INVALID_GUESTS", "rooms must be between 1 and 10");
        }
        int adults = adultsParam == null ? Math.max(2, rooms) : adultsParam;
        if (adults < 1 || adults > 10) {
            throw new DiscoveryValidationException("INVALID_GUESTS", "adults must be between 1 and 10");
        }
        if (rooms > adults) {
            throw new RoomsExceedAdultsException();
        }
        List<Integer> ages = childrenAges == null ? List.of() : childrenAges;
        if (ages.size() > 10 || ages.stream().anyMatch(a -> a == null || a < 0 || a > 17)) {
            throw new DiscoveryValidationException("INVALID_GUESTS", "up to 10 children aged 0..17");
        }
        LocalDate from = resolveFrom(fromParam);
        int days = daysParam == null ? 30 : daysParam;
        if (days < 1 || days > 90) {
            throw new DiscoveryValidationException("INVALID_DATES", "days must be between 1 and 90");
        }
        int page = pageParam == null ? 0 : pageParam;
        int size = sizeParam == null ? 10 : sizeParam;
        if (page < 0 || size < 1 || size > 50) {
            throw new IllegalArgumentException("page must be >= 0 and size between 1 and 50");
        }
        BigDecimal maxPrice = parseMaxPrice(maxPriceParam);
        Comparator<HotelDiscoveryItem> order = sortOrder(sortParam == null ? "price" : sortParam);

        List<HotelResponse> candidates = amenities == null ? hotelService.search(city, null, minStars)
                : hotelService.searchAmong(amenities.hotelIds(), city, null, minStars);
        HotelDiscoveryRepository.Snapshot snapshot =
                repository.load(candidates.stream().map(HotelResponse::id).toList(), from, from.plusDays(days - 1L));
        if (amenities != null) {
            snapshot = new HotelDiscoveryRepository.Snapshot(snapshot.roomTypes().stream()
                    .filter(rt -> amenities.allowsRoomType(rt.getHotelId(), rt.getId())).toList(),
                    snapshot.ratePlans(), snapshot.inventory(), snapshot.rates());
        }
        Map<UUID, OneNightPricer> pricers = OneNightPricer.perHotel(snapshot, resolver, rooms, adults, ages.size());

        List<HotelResponse> bookable = new ArrayList<>();
        List<Window> stats = new ArrayList<>();
        for (HotelResponse hotel : candidates) {
            OneNightPricer pricer = pricers.get(hotel.id());
            if (pricer == null) {
                continue;
            }
            Money best = null;
            LocalDate bestDate = null;
            int nights = 0;
            for (int i = 0; i < days; i++) {
                LocalDate night = from.plusDays(i);
                Money price = pricer.cheapest(night);
                if (price == null) {
                    continue;
                }
                nights++;
                if (best == null || price.amount().compareTo(best.amount()) < 0) {
                    best = price;
                    bestDate = night;
                }
            }
            if (nights > 0 && (maxPrice == null || best.amount().compareTo(maxPrice) <= 0)) {
                bookable.add(hotel);
                stats.add(new Window(best, bestDate, nights));
            }
        }

        List<HotelResponse> enriched = reviewService.enrich(bookable);
        List<HotelDiscoveryItem> items = new ArrayList<>();
        for (int i = 0; i < enriched.size(); i++) {
            Window w = stats.get(i);
            items.add(HotelDiscoveryItem.of(enriched.get(i), w.best(), w.bestDate(), w.nights()));
        }
        items.sort(order);

        long total = items.size();
        int start = (int) Math.min((long) page * size, total);
        List<HotelDiscoveryItem> slice = items.subList(start, (int) Math.min(start + (long) size, total));
        Map<UUID, HotelMediaService.Cover> covers = slice.isEmpty() ? Map.of()
                : mediaService.covers(slice.stream().map(HotelDiscoveryItem::id).collect(Collectors.toSet()));
        List<HotelDiscoveryItem> withCovers = slice.stream().map(it -> withCover(it, covers.get(it.id()))).toList();
        return new DiscoveryPage(withCovers, total);
    }

    public List<CalendarDay> calendar(UUID hotelId, LocalDate fromParam, Integer daysParam, Integer adultsParam,
                                      Integer roomsParam, List<Integer> childrenAges) {
        LocalDate from = resolveFrom(fromParam);
        int days = daysParam == null ? 60 : daysParam;
        if (days < 1 || days > 120) {
            throw new DiscoveryValidationException("INVALID_DATES", "days must be between 1 and 120");
        }
        // Same guest bounds as AvailabilityServiceImpl, so a calendar night never claims what availability refuses.
        int rooms = roomsParam == null ? 1 : roomsParam;
        int adults = adultsParam == null ? Math.max(2, rooms) : adultsParam;
        List<Integer> ages = childrenAges == null ? List.of() : childrenAges;
        if (adults < 1 || adults > 20 || rooms < 1 || rooms > 10 || ages.size() > 10
                || ages.stream().anyMatch(a -> a == null || a < 0 || a > 17)) {
            throw new DiscoveryValidationException("INVALID_GUESTS",
                    "adults 1..20, rooms 1..10, up to 10 children aged 0..17");
        }
        if (rooms > adults) {
            throw new RoomsExceedAdultsException();
        }
        if (!hotelService.isPublic(hotelId)) {
            throw new ResourceNotFoundException("Hotel", "id", hotelId);
        }
        HotelResponse hotel = hotelService.getById(hotelId);
        OneNightPricer pricer = OneNightPricer.perHotel(repository.load(List.of(hotelId), from, from.plusDays(days - 1L)),
                resolver, rooms, adults, ages.size()).get(hotelId);
        List<CalendarDay> out = new ArrayList<>(days);
        for (int i = 0; i < days; i++) {
            LocalDate night = from.plusDays(i);
            Money price = pricer == null ? null : pricer.cheapest(night);
            out.add(new CalendarDay(night, price != null, price));
        }
        return out;
    }

    private static BigDecimal parseMaxPrice(String raw) {
        if (raw == null) {
            return null;
        }
        BigDecimal value;
        try {
            value = new BigDecimal(raw.trim());
        } catch (NumberFormatException e) {
            throw new DiscoveryValidationException("INVALID_PRICE", "maxPrice must be a number greater than 0");
        }
        if (value.signum() <= 0) {
            throw new DiscoveryValidationException("INVALID_PRICE", "maxPrice must be a number greater than 0");
        }
        return value;
    }

    private LocalDate resolveFrom(LocalDate from) {
        LocalDate today = LocalDate.now(clock.withZone(ZONE));
        if (from == null) {
            return today;
        }
        if (from.isBefore(today)) {
            throw new DiscoveryValidationException("INVALID_DATES", "from cannot be in the past");
        }
        return from;
    }

    private static Comparator<HotelDiscoveryItem> sortOrder(String sort) {
        Comparator<HotelDiscoveryItem> byName = Comparator.comparing(
                (HotelDiscoveryItem h) -> h.name() == null ? "" : h.name().toLowerCase(Locale.ROOT))
                .thenComparing(h -> h.id().toString());
        return switch (sort.toLowerCase(Locale.ROOT)) {
            case "price" -> Comparator.comparing((HotelDiscoveryItem h) -> h.fromPrice().amount()).thenComparing(byName);
            case "rating" -> Comparator.comparing(
                    (HotelDiscoveryItem h) -> h.reviewCount() > 0 ? h.averageScore() : null,
                    Comparator.nullsLast(Comparator.<Double>reverseOrder())).thenComparing(byName);
            case "stars" -> Comparator.comparing(HotelDiscoveryItem::starRating, Comparator.reverseOrder())
                    .thenComparing(byName);
            default -> throw new IllegalArgumentException("sort must be price, rating or stars");
        };
    }

    private static HotelDiscoveryItem withCover(HotelDiscoveryItem h, HotelMediaService.Cover cover) {
        return new HotelDiscoveryItem(h.id(), h.organizationId(), h.name(), h.city(), h.country(), h.address(),
                h.starRating(), h.description(), h.latitude(), h.longitude(), h.active(), h.roomCount(),
                h.createdAt(), h.updatedAt(), h.averageScore(), h.reviewCount(), h.publicationStatus(),
                h.contentVersion(), cover == null ? null : cover.mediaId(), cover == null ? null : cover.credit(),
                h.fromPrice(), h.fromDate(), h.availableNights());
    }

    private record Window(Money best, LocalDate bestDate, int nights) {}
}
