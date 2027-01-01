package com.waylo.hotelservice.discovery;

import com.waylo.hotelservice.client.AuthAccessClient;
import com.waylo.hotelservice.discovery.DiscoveryDtos.CalendarDay;
import com.waylo.hotelservice.discovery.DiscoveryDtos.DiscoveryPage;
import com.waylo.hotelservice.discovery.DiscoveryDtos.HotelDiscoveryItem;
import com.waylo.hotelservice.domain.CatalogStatus;
import com.waylo.hotelservice.domain.DailyInventory;
import com.waylo.hotelservice.domain.DailyRate;
import com.waylo.hotelservice.domain.Hotel;
import com.waylo.hotelservice.domain.HotelRoomType;
import com.waylo.hotelservice.domain.PublicationStatus;
import com.waylo.hotelservice.domain.RatePlan;
import com.waylo.hotelservice.dto.AvailabilityResponse;
import com.waylo.hotelservice.dto.AvailableOfferResponse;
import com.waylo.hotelservice.dto.HotelResponse;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.media.HotelMediaService;
import com.waylo.hotelservice.repository.DailyInventoryRepository;
import com.waylo.hotelservice.repository.DailyRateRepository;
import com.waylo.hotelservice.repository.HotelRepository;
import com.waylo.hotelservice.repository.HotelRoomTypeRepository;
import com.waylo.hotelservice.repository.RatePlanRepository;
import com.waylo.hotelservice.service.AvailabilityServiceImpl;
import com.waylo.hotelservice.service.HotelService;
import com.waylo.hotelservice.service.OccupancyRateResolver;
import com.waylo.hotelservice.service.ReviewService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class HotelDiscoveryServiceTest {

    /** 2026-06-10 21:30 UTC = 2026-06-11 00:30 in Istanbul: "today" must be the Istanbul date. */
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-06-10T21:30:00Z"), ZoneOffset.UTC);
    private static final LocalDate TODAY = LocalDate.of(2026, 6, 11);

    private final HotelService hotelService = mock(HotelService.class);
    private final ReviewService reviewService = mock(ReviewService.class);
    private final HotelMediaService mediaService = mock(HotelMediaService.class);
    private final OccupancyRateResolver resolver = new OccupancyRateResolver();

    /** In-memory rows served by the discovery repository and (for parity) the availability repositories. */
    private final List<HotelRoomType> roomTypes = new ArrayList<>();
    private final List<RatePlan> ratePlans = new ArrayList<>();
    private final List<DailyInventory> inventory = new ArrayList<>();
    private final List<DailyRate> rates = new ArrayList<>();

    private final HotelDiscoveryRepository repository = new HotelDiscoveryRepository(null) {
        @Override
        public Snapshot load(Collection<UUID> ids, LocalDate first, LocalDate last) {
            return new Snapshot(
                    roomTypes.stream().filter(r -> ids.contains(r.getHotelId())
                            && r.getStatus() == CatalogStatus.ACTIVE).toList(),
                    ratePlans.stream().filter(p -> ids.contains(p.getHotelId())
                            && p.getStatus() == CatalogStatus.ACTIVE).toList(),
                    inventory.stream().filter(d -> ids.contains(d.getHotelId())
                            && !d.getStayDate().isBefore(first) && !d.getStayDate().isAfter(last)).toList(),
                    rates.stream().filter(d -> ids.contains(d.getHotelId())
                            && !d.getStayDate().isBefore(first) && !d.getStayDate().isAfter(last)).toList());
        }
    };

    private HotelDiscoveryService service;
    private final UUID orgId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        service = new HotelDiscoveryService(hotelService, repository, resolver, reviewService, mediaService, CLOCK);
        when(reviewService.enrich(anyList())).thenAnswer(inv -> inv.getArgument(0));
        when(mediaService.covers(any())).thenReturn(Map.of());
    }

    // ---- fixtures ---------------------------------------------------------------------------------------

    private HotelResponse hotel(String name, int stars, UUID org) {
        return new HotelResponse(UUID.randomUUID(), org, name, "İstanbul", "Türkiye", "addr", stars, "d",
                null, null, true, 1, null, null);
    }

    private HotelRoomType roomType(UUID hotelId, int maxAdults, int maxChildren, int maxOccupancy) {
        HotelRoomType rt = new HotelRoomType();
        rt.setId(UUID.randomUUID());
        rt.setHotelId(hotelId);
        rt.setCode("RT" + roomTypes.size());
        rt.setName("Room " + roomTypes.size());
        rt.setMaxAdults(maxAdults);
        rt.setMaxChildren(maxChildren);
        rt.setMaxOccupancy(maxOccupancy);
        rt.setStatus(CatalogStatus.ACTIVE);
        roomTypes.add(rt);
        return rt;
    }

    private RatePlan ratePlan(UUID hotelId, CatalogStatus status) {
        RatePlan rp = new RatePlan();
        rp.setId(UUID.randomUUID());
        rp.setHotelId(hotelId);
        rp.setCode("RP" + ratePlans.size());
        rp.setName("Plan " + ratePlans.size());
        rp.setStatus(status);
        ratePlans.add(rp);
        return rp;
    }

    private DailyInventory stock(HotelRoomType rt, LocalDate date, int allotment, int held, boolean stopSell) {
        DailyInventory di = new DailyInventory();
        di.setId(UUID.randomUUID());
        di.setHotelId(rt.getHotelId());
        di.setRoomTypeId(rt.getId());
        di.setStayDate(date);
        di.setAllotment(allotment);
        di.setHeld(held);
        di.setStopSell(stopSell);
        inventory.add(di);
        return di;
    }

    private void rate(HotelRoomType rt, RatePlan rp, LocalDate date, int occupancy, String amount, String currency) {
        DailyRate dr = new DailyRate();
        dr.setId(UUID.randomUUID());
        dr.setHotelId(rt.getHotelId());
        dr.setRoomTypeId(rt.getId());
        dr.setRatePlanId(rp.getId());
        dr.setStayDate(date);
        dr.setOccupancy(occupancy);
        dr.setAmount(new BigDecimal(amount));
        dr.setCurrency(currency);
        rates.add(dr);
    }

    /** One room type (2 adults), one plan, stock + 2-person rate on the given night. */
    private void sellable(HotelResponse h, LocalDate night, String amount) {
        HotelRoomType rt = roomType(h.id(), 2, 0, 2);
        RatePlan rp = ratePlan(h.id(), CatalogStatus.ACTIVE);
        stock(rt, night, 3, 0, false);
        rate(rt, rp, night, 2, amount, "TRY");
    }

    private DiscoveryPage discover(String sort) {
        return service.discover("istanbul", null, null, null, null, null, sort, null);
    }

    // ---- validation -------------------------------------------------------------------------------------

    @Test
    void discoverWithoutCityMeansEveryPublicHotel() {
        HotelResponse a = hotel("A", 4, UUID.randomUUID());
        when(hotelService.search(null, null, null)).thenReturn(List.of(a));
        when(hotelService.search("  ", null, null)).thenReturn(List.of(a));
        sellable(a, TODAY, "100.00");

        assertThat(service.discover(null, null, null, null, null, null, null, null).total()).isEqualTo(1);
        assertThat(service.discover("  ", null, null, null, null, null, null, null).total()).isEqualTo(1);
    }

    @Test
    void discoverRejectsGuestsOutsideOneToTen() {
        assertThatThrownBy(() -> service.discover("x", 0, null, null, null, null, null, null))
                .extracting("code").isEqualTo("INVALID_GUESTS");
        assertThatThrownBy(() -> service.discover("x", 11, null, null, null, null, null, null))
                .extracting("code").isEqualTo("INVALID_GUESTS");
    }

    @Test
    void discoverRejectsPastFromAndBadDays() {
        assertThatThrownBy(() -> service.discover("x", 2, TODAY.minusDays(1), null, null, null, null, null))
                .extracting("code").isEqualTo("INVALID_DATES");
        assertThatThrownBy(() -> service.discover("x", 2, null, 0, null, null, null, null))
                .extracting("code").isEqualTo("INVALID_DATES");
        assertThatThrownBy(() -> service.discover("x", 2, null, 91, null, null, null, null))
                .extracting("code").isEqualTo("INVALID_DATES");
    }

    @Test
    void discoverRejectsBadPagingAndSort() {
        assertThatThrownBy(() -> service.discover("x", 2, null, null, -1, null, null, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.discover("x", 2, null, null, null, 51, null, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.discover("x", 2, null, null, null, null, "cheap", null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void calendarValidatesDaysAndGuests() {
        UUID id = UUID.randomUUID();
        assertThatThrownBy(() -> service.calendar(id, null, 121, null, null, null))
                .extracting("code").isEqualTo("INVALID_DATES");
        assertThatThrownBy(() -> service.calendar(id, TODAY.minusDays(1), null, null, null, null))
                .extracting("code").isEqualTo("INVALID_DATES");
        assertThatThrownBy(() -> service.calendar(id, null, null, 0, null, null))
                .extracting("code").isEqualTo("INVALID_GUESTS");
        assertThatThrownBy(() -> service.calendar(id, null, null, 2, 11, null))
                .extracting("code").isEqualTo("INVALID_GUESTS");
        assertThatThrownBy(() -> service.calendar(id, null, null, 2, 1, List.of(18)))
                .extracting("code").isEqualTo("INVALID_GUESTS");
    }

    @Test
    void calendarOfNonPublicHotelIs404() {
        UUID id = UUID.randomUUID();
        when(hotelService.isPublic(id)).thenReturn(false);
        assertThatThrownBy(() -> service.calendar(id, null, null, null, null, null))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    // ---- discover behaviour -----------------------------------------------------------------------------

    @Test
    void discoverUsesPublicCitySearchWithMinStarsAndIstanbulToday() {
        when(hotelService.search("istanbul", null, 4)).thenReturn(List.of());
        DiscoveryPage page = service.discover("istanbul", null, null, null, null, null, null, 4);
        assertThat(page.items()).isEmpty();
        assertThat(page.total()).isZero();
        verify(hotelService).search("istanbul", null, 4);
        verify(mediaService, never()).covers(any());
    }

    @Test
    void discoverListsOnlyHotelsWithABookableNightAndComputesFromPriceDateAndNights() {
        HotelResponse a = hotel("A", 3, orgId);
        HotelResponse noStock = hotel("NoStock", 3, orgId);
        when(hotelService.search("istanbul", null, null)).thenReturn(List.of(a, noStock));

        HotelRoomType rt = roomType(a.id(), 2, 0, 2);
        RatePlan rp = ratePlan(a.id(), CatalogStatus.ACTIVE);
        for (int i = 0; i < 3; i++) {
            stock(rt, TODAY.plusDays(i), 2, 0, false);
        }
        rate(rt, rp, TODAY, 2, "300.00", "TRY");
        rate(rt, rp, TODAY.plusDays(1), 2, "250.00", "TRY");
        rate(rt, rp, TODAY.plusDays(2), 2, "280.00", "TRY");
        rate(rt, rp, TODAY.plusDays(40), 2, "10.00", "TRY"); // outside the 30-day window

        HotelRoomType rt2 = roomType(noStock.id(), 2, 0, 2);
        RatePlan rp2 = ratePlan(noStock.id(), CatalogStatus.ACTIVE);
        stock(rt2, TODAY, 1, 1, false); // fully held
        rate(rt2, rp2, TODAY, 2, "100.00", "TRY");

        DiscoveryPage page = discover(null);
        assertThat(page.total()).isEqualTo(1);
        HotelDiscoveryItem item = page.items().get(0);
        assertThat(item.id()).isEqualTo(a.id());
        assertThat(item.fromPrice().amount()).isEqualByComparingTo("250.00");
        assertThat(item.fromPrice().currency()).isEqualTo("TRY");
        assertThat(item.fromDate()).isEqualTo(TODAY.plusDays(1));
        assertThat(item.availableNights()).isEqualTo(3);
    }

    @Test
    void discoverWithChildrenNeedsAFittingRoomAndPricesTheFamilyOccupancy() {
        HotelResponse h = hotel("H", 3, orgId);
        when(hotelService.search("istanbul", null, null)).thenReturn(List.of(h));
        HotelRoomType adultsOnly = roomType(h.id(), 2, 0, 2);
        HotelRoomType family = roomType(h.id(), 2, 2, 4);
        RatePlan rp = ratePlan(h.id(), CatalogStatus.ACTIVE);
        stock(adultsOnly, TODAY, 5, 0, false);
        rate(adultsOnly, rp, TODAY, 2, "80.00", "TRY");
        stock(family, TODAY, 5, 0, false);
        rate(family, rp, TODAY, 2, "100.00", "TRY");
        rate(family, rp, TODAY, 4, "160.00", "TRY");

        // adults only: the cheaper adult room
        assertThat(service.discover("istanbul", 2, TODAY, 1, null, null, null, null, null, null).items().get(0)
                .fromPrice().amount()).isEqualByComparingTo("80.00");
        // two children: only the family room fits, priced for 4 guests
        assertThat(service.discover("istanbul", 2, TODAY, 1, null, null, null, null, null, List.of(8, 1)).items().get(0)
                .fromPrice().amount()).isEqualByComparingTo("160.00");
        // three children: no room fits, the hotel drops out
        assertThat(service.discover("istanbul", 2, TODAY, 1, null, null, null, null, null, List.of(8, 5, 1)).total())
                .isZero();
    }

    @Test
    void discoverRejectsBadChildrenAges() {
        assertThatThrownBy(() -> service.discover("x", 2, null, null, null, null, null, null, null, List.of(18)))
                .extracting("code").isEqualTo("INVALID_GUESTS");
        assertThatThrownBy(() -> service.discover("x", 2, null, null, null, null, null, null, null, List.of(-1)))
                .extracting("code").isEqualTo("INVALID_GUESTS");
        assertThatThrownBy(() -> service.discover("x", 2, null, null, null, null, null, null, null,
                List.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11)))
                .extracting("code").isEqualTo("INVALID_GUESTS");
    }

    @Test
    void discoverSkipsStopSellInactivePlanAndUnfittingRooms() {
        HotelResponse h = hotel("H", 3, orgId);
        when(hotelService.search("istanbul", null, null)).thenReturn(List.of(h));
        HotelRoomType single = roomType(h.id(), 1, 0, 1);
        RatePlan active = ratePlan(h.id(), CatalogStatus.ACTIVE);
        RatePlan inactive = ratePlan(h.id(), CatalogStatus.INACTIVE);
        stock(single, TODAY, 5, 0, false);
        rate(single, active, TODAY, 1, "10.00", "TRY"); // room too small for 2 adults
        HotelRoomType dbl = roomType(h.id(), 2, 0, 3);
        stock(dbl, TODAY, 5, 0, true); // stop sell
        rate(dbl, active, TODAY, 2, "20.00", "TRY");
        stock(dbl, TODAY.plusDays(1), 5, 0, false);
        rate(dbl, inactive, TODAY.plusDays(1), 2, "5.00", "TRY");
        rate(dbl, active, TODAY.plusDays(1), 3, "90.00", "TRY"); // occupancy 3 row prices 2 adults upward

        HotelDiscoveryItem item = discover(null).items().get(0);
        assertThat(item.availableNights()).isEqualTo(1);
        assertThat(item.fromDate()).isEqualTo(TODAY.plusDays(1));
        assertThat(item.fromPrice().amount()).isEqualByComparingTo("90.00");
    }

    @Test
    void discoverSortsByPriceRatingAndStarsWithNameTies() {
        HotelResponse cheap = hotel("Cheap", 3, orgId).withReviews(3.0, 2);
        HotelResponse bravo = hotel("Bravo", 5, orgId);
        HotelResponse alpha = hotel("alpha", 5, orgId).withReviews(4.5, 10);
        when(hotelService.search("istanbul", null, null)).thenReturn(List.of(cheap, bravo, alpha));
        sellable(cheap, TODAY, "100.00");
        sellable(bravo, TODAY, "200.00");
        sellable(alpha, TODAY, "200.00");

        assertThat(discover("price").items()).extracting(HotelDiscoveryItem::name)
                .containsExactly("Cheap", "alpha", "Bravo");
        assertThat(discover("rating").items()).extracting(HotelDiscoveryItem::name)
                .containsExactly("alpha", "Cheap", "Bravo");
        assertThat(discover("stars").items()).extracting(HotelDiscoveryItem::name)
                .containsExactly("alpha", "Bravo", "Cheap");
    }

    @Test
    void discoverMaxPriceFiltersByFromPriceInclusiveAndTotalCountsAfterFilter() {
        HotelResponse a = hotel("A", 3, orgId);
        HotelResponse b = hotel("B", 3, orgId);
        HotelResponse c = hotel("C", 3, orgId);
        when(hotelService.search("istanbul", null, null)).thenReturn(List.of(a, b, c));
        sellable(a, TODAY, "100.00");
        sellable(b, TODAY, "200.00");
        sellable(c, TODAY, "300.00");

        DiscoveryPage page = service.discover("istanbul", null, null, null, null, null, "price", null, "200");
        assertThat(page.total()).isEqualTo(2);
        assertThat(page.items()).extracting(HotelDiscoveryItem::name).containsExactly("A", "B");

        DiscoveryPage paged = service.discover("istanbul", null, null, null, 0, 1, "price", null, "250.5");
        assertThat(paged.total()).isEqualTo(2);
        assertThat(paged.items()).hasSize(1);

        assertThat(service.discover("istanbul", null, null, null, null, null, null, null, "50").total()).isZero();
    }

    @Test
    void discoverRejectsInvalidMaxPrice() {
        for (String bad : new String[] {"0", "-5", "abc", ""}) {
            assertThatThrownBy(() -> service.discover("x", null, null, null, null, null, null, null, bad))
                    .isInstanceOf(DiscoveryValidationException.class)
                    .extracting("code").isEqualTo("INVALID_PRICE");
        }
    }

    @Test
    void discoverPagesAfterSortingAndAddsCoversOfThePageOnly() {
        List<HotelResponse> hotels = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            HotelResponse h = hotel("H" + i, 3, orgId);
            hotels.add(h);
            sellable(h, TODAY, String.valueOf(100 + i));
        }
        when(hotelService.search("istanbul", null, null)).thenReturn(hotels);
        UUID cover = UUID.randomUUID();
        when(mediaService.covers(Set.of(hotels.get(2).id(), hotels.get(3).id())))
                .thenReturn(Map.of(hotels.get(2).id(), new HotelMediaService.Cover(cover, "Fotoğraf: Ada · CC BY-SA 3.0")));

        DiscoveryPage page = service.discover("istanbul", 2, null, 30, 1, 2, "price", null);
        assertThat(page.total()).isEqualTo(5);
        assertThat(page.items()).extracting(HotelDiscoveryItem::name).containsExactly("H2", "H3");
        assertThat(page.items().get(0).coverMediaId()).isEqualTo(cover);
        assertThat(page.items().get(0).coverCredit()).isEqualTo("Fotoğraf: Ada · CC BY-SA 3.0");
        assertThat(page.items().get(1).coverMediaId()).isNull();
        assertThat(page.items().get(1).coverCredit()).isNull();
        verify(mediaService, org.mockito.Mockito.times(1)).covers(any());

        assertThat(service.discover("istanbul", 2, null, 30, 9, 2, "price", null).items()).isEmpty();
    }

    @Test
    void discoverCarriesReviewAggregates() {
        HotelResponse h = hotel("H", 3, orgId);
        when(hotelService.search("istanbul", null, null)).thenReturn(List.of(h));
        when(reviewService.enrich(anyList())).thenAnswer(inv -> {
            List<HotelResponse> in = inv.getArgument(0);
            return in.stream().map(x -> x.withReviews(4.2, 7)).toList();
        });
        sellable(h, TODAY, "100.00");
        HotelDiscoveryItem item = discover(null).items().get(0);
        assertThat(item.averageScore()).isEqualTo(4.2);
        assertThat(item.reviewCount()).isEqualTo(7);
    }

    // ---- calendar behaviour -----------------------------------------------------------------------------

    @Test
    void calendarReportsEveryNightWithRoomsMultipliedAndChildrenFit() {
        HotelResponse h = hotel("H", 3, orgId);
        when(hotelService.isPublic(h.id())).thenReturn(true);
        when(hotelService.getById(h.id())).thenReturn(h);
        HotelRoomType family = roomType(h.id(), 2, 1, 3);
        RatePlan rp = ratePlan(h.id(), CatalogStatus.ACTIVE);
        stock(family, TODAY, 2, 0, false);
        rate(family, rp, TODAY, 3, "150.00", "EUR");
        stock(family, TODAY.plusDays(1), 1, 0, false); // only one room left, two requested
        rate(family, rp, TODAY.plusDays(1), 3, "150.00", "EUR");

        List<CalendarDay> days = service.calendar(h.id(), null, 3, 2, 2, List.of(5));
        assertThat(days).extracting(CalendarDay::date)
                .containsExactly(TODAY, TODAY.plusDays(1), TODAY.plusDays(2));
        assertThat(days.get(0).available()).isTrue();
        assertThat(days.get(0).price().amount()).isEqualByComparingTo("300.00");
        assertThat(days.get(0).price().currency()).isEqualTo("EUR");
        assertThat(days.get(1).available()).isFalse();
        assertThat(days.get(1).price()).isNull();
        assertThat(days.get(2).available()).isFalse();
    }

    @Test
    void calendarDefaultsToSixtyNightsFromToday() {
        HotelResponse h = hotel("H", 3, orgId);
        when(hotelService.isPublic(h.id())).thenReturn(true);
        when(hotelService.getById(h.id())).thenReturn(h);
        List<CalendarDay> days = service.calendar(h.id(), null, null, null, null, null);
        assertThat(days).hasSize(60);
        assertThat(days.get(0).date()).isEqualTo(TODAY);
        assertThat(days).noneMatch(CalendarDay::available);
    }

    // ---- parity with AvailabilityService ----------------------------------------------------------------

    /**
     * Builds a hotel with several room types, plans, occupancy rows, holds, stop-sell and mixed currencies,
     * then checks every night: calendar and discover agree with a real AvailabilityServiceImpl run on the
     * same rows for the same 1-night stay (bookable iff offers non-empty, price == cheapest totalAmount).
     */
    @Test
    void discoverAndCalendarMatchAvailabilityServiceForOneNightStays() {
        HotelResponse h = hotel("Parity", 4, orgId);
        HotelRoomType small = roomType(h.id(), 2, 0, 2);
        HotelRoomType family = roomType(h.id(), 3, 2, 4);
        HotelRoomType retired = roomType(h.id(), 4, 2, 4);
        retired.setStatus(CatalogStatus.INACTIVE);
        RatePlan bb = ratePlan(h.id(), CatalogStatus.ACTIVE);
        RatePlan ro = ratePlan(h.id(), CatalogStatus.ACTIVE);
        RatePlan closed = ratePlan(h.id(), CatalogStatus.INACTIVE);
        int days = 14;
        for (int i = 0; i < days; i++) {
            LocalDate d = TODAY.plusDays(i);
            stock(small, d, 3, i % 4 == 0 ? 3 : 1, i == 5);
            stock(family, d, i % 3 == 0 ? 0 : 2, 0, false);
            stock(retired, d, 9, 0, false);
            rate(small, bb, d, 1, String.valueOf(80 + i), "TRY");
            if (i % 2 == 0) rate(small, bb, d, 2, String.valueOf(120 + i), "TRY");
            rate(small, ro, d, 2, String.valueOf(110 + 3 * i), i == 7 ? "EUR" : "TRY");
            rate(family, bb, d, 3, String.valueOf(130 + i), "TRY");
            rate(family, ro, d, 4, String.valueOf(125 + 2 * i), "TRY");
            rate(retired, bb, d, 2, "1.00", "TRY");
            rate(small, closed, d, 2, "2.00", "TRY");
        }
        AvailabilityServiceImpl availability = availabilityOver(h);
        when(hotelService.isPublic(h.id())).thenReturn(true);
        when(hotelService.getById(h.id())).thenReturn(h);
        when(hotelService.search("istanbul", null, null)).thenReturn(List.of(h));

        for (int adults = 1; adults <= 6; adults++) {
            for (List<Integer> ages : List.of(List.<Integer>of(), List.of(4), List.of(4, 9))) {
                for (int rooms = 1; rooms <= Math.min(3, adults); rooms++) {
                    List<CalendarDay> calendar = service.calendar(h.id(), TODAY, days, adults, rooms, ages);
                    for (CalendarDay day : calendar) {
                        AvailabilityResponse r = availability.getAvailability(
                                h.id(), day.date(), day.date().plusDays(1), rooms, adults, ages);
                        Optional<AvailableOfferResponse> cheapest = r.offers().stream()
                                .min(Comparator.comparing(AvailableOfferResponse::totalAmount));
                        String ctx = day.date() + " adults=" + adults + " ages=" + ages + " rooms=" + rooms;
                        assertThat(day.available()).as(ctx).isEqualTo(cheapest.isPresent());
                        cheapest.ifPresent(o -> {
                            assertThat(day.price().amount()).as(ctx).isEqualByComparingTo(o.totalAmount());
                            assertThat(day.price().currency()).as(ctx).isEqualTo(o.currency());
                            assertThat(o.nightly().stream().map(n -> n.amount())
                                    .reduce(BigDecimal.ZERO, BigDecimal::add)).as(ctx)
                                    .isEqualByComparingTo(o.totalAmount());
                        });
                    }
                }
            }
            for (int rooms = 1; rooms <= Math.min(3, adults); rooms++) {
                DiscoveryPage page = service.discover("istanbul", adults, TODAY, days, 0, 10, "price", null, null,
                        null, rooms);
                List<CalendarDay> one = service.calendar(h.id(), TODAY, days, adults, rooms, List.of());
                List<CalendarDay> bookable = one.stream().filter(CalendarDay::available).toList();
                if (bookable.isEmpty()) {
                    assertThat(page.items()).isEmpty();
                    continue;
                }
                CalendarDay min = bookable.stream().min(Comparator.comparing(d -> d.price().amount())).orElseThrow();
                HotelDiscoveryItem item = page.items().get(0);
                assertThat(item.availableNights()).isEqualTo(bookable.size());
                assertThat(item.fromPrice().amount()).isEqualByComparingTo(min.price().amount());
                assertThat(item.fromDate()).isEqualTo(min.date());
            }
        }
    }

    // ---- PERSONA-FIXES 13: rooms in discover and calendar ---------------------------------------------------

    @Test
    void discoverTakesRoomsAndPricesTheWholeGroupOverTheRooms() {
        HotelResponse h = hotel("Two rooms", 4, orgId);
        HotelRoomType rt = roomType(h.id(), 2, 0, 4);
        RatePlan rp = ratePlan(h.id(), CatalogStatus.ACTIVE);
        stock(rt, TODAY, 5, 0, false);
        rate(rt, rp, TODAY, 2, "100.00", "TRY");
        rate(rt, rp, TODAY, 4, "181.00", "TRY");
        when(hotelService.search("istanbul", null, null)).thenReturn(List.of(h));

        // 4 adults in ONE room do not fit (maxAdults 2): the hotel is not bookable
        assertThat(service.discover("istanbul", 4, TODAY, 1, null, null, null, null, null, null, 1).total()).isZero();
        // 4 adults in 2 rooms: 2 x the two-person rate, never 2 x the four-person rate
        assertThat(service.discover("istanbul", 4, TODAY, 1, null, null, null, null, null, null, 2).items().get(0)
                .fromPrice().amount()).isEqualByComparingTo("200.00");
        // 6 adults need 3 rooms (default rooms = 1 finds nothing)
        assertThat(service.discover("istanbul", 6, TODAY, 1, null, null, null, null, null, null, 3).items().get(0)
                .fromPrice().amount()).isEqualByComparingTo("300.00");
        // missing adults count one adult per room, at least the old default of 2
        assertThat(service.discover("istanbul", null, TODAY, 1, null, null, null, null, null, null, 3).total())
                .isEqualTo(1);
    }

    @Test
    void discoverAndCalendarRefuseBadRoomsAndMoreRoomsThanAdults() {
        assertThatThrownBy(() -> service.discover("x", 2, null, null, null, null, null, null, null, null, 0))
                .isInstanceOf(DiscoveryValidationException.class);
        assertThatThrownBy(() -> service.discover("x", 2, null, null, null, null, null, null, null, null, 11))
                .isInstanceOf(DiscoveryValidationException.class);
        assertThatThrownBy(() -> service.discover("x", 2, null, null, null, null, null, null, null, null, 3))
                .isInstanceOf(com.waylo.hotelservice.exception.RoomsExceedAdultsException.class)
                .hasMessage("Her odada en az bir yetişkin olmalı.")
                .extracting("code", "status").containsExactly("ROOMS_EXCEED_ADULTS", 400);
        assertThatThrownBy(() -> service.calendar(UUID.randomUUID(), TODAY, 3, 2, 3, List.of()))
                .isInstanceOf(com.waylo.hotelservice.exception.RoomsExceedAdultsException.class);
    }

    /** 13.2: the quote total, the availability total and the calendar price are one number for the same night. */
    @Test
    void quoteAvailabilityAndCalendarAgreeForSeveralRooms() {
        HotelResponse h = hotel("Three way", 4, orgId);
        HotelRoomType rt = roomType(h.id(), 3, 2, 4);
        RatePlan rp = ratePlan(h.id(), CatalogStatus.ACTIVE);
        stock(rt, TODAY, 4, 0, false);
        stock(rt, TODAY.plusDays(1), 4, 0, false);
        for (LocalDate d : List.of(TODAY, TODAY.plusDays(1))) {
            String bump = d.equals(TODAY) ? "0" : "7";
            rate(rt, rp, d, 1, "70." + bump, "TRY");
            rate(rt, rp, d, 2, "100." + bump, "TRY");
            rate(rt, rp, d, 3, "140." + bump, "TRY");
            rate(rt, rp, d, 4, "181." + bump, "TRY");
        }
        when(hotelService.isPublic(h.id())).thenReturn(true);
        when(hotelService.getById(h.id())).thenReturn(h);
        AvailabilityServiceImpl availability = availabilityOver(h);
        com.waylo.hotelservice.service.QuoteServiceImpl quotes = quoteOver(h, rt, rp);

        int compared = 0;
        for (int adults = 1; adults <= 8; adults++) {
            for (List<Integer> ages : List.of(List.<Integer>of(), List.of(4), List.of(4, 9))) {
                for (int rooms = 1; rooms <= Math.min(4, adults); rooms++) {
                    String ctx = "adults=" + adults + " ages=" + ages + " rooms=" + rooms;
                    AvailabilityResponse r = availability.getAvailability(
                            h.id(), TODAY, TODAY.plusDays(2), rooms, adults, ages);
                    CalendarDay cal = service.calendar(h.id(), TODAY, 1, adults, rooms, ages).get(0);
                    if (r.offers().isEmpty()) {
                        assertThat(quoteFails(quotes, h, rt, rp, rooms, adults, ages)).as(ctx).isTrue();
                        continue;
                    }
                    AvailableOfferResponse o = r.offers().get(0);
                    com.waylo.hotelservice.dto.QuoteResponse q = quotes.createQuote(
                            new com.waylo.hotelservice.dto.QuoteCreateRequest(h.id(), rt.getId(), rp.getId(),
                                    TODAY, TODAY.plusDays(2), rooms, adults, ages), UUID.randomUUID());
                    assertThat(q.totalAmount()).as(ctx).isEqualByComparingTo(o.totalAmount());
                    assertThat(q.roomGuests()).as(ctx).isEqualTo(o.roomGuests());
                    assertThat(q.nightly().stream().map(n -> n.amount()).reduce(BigDecimal.ZERO, BigDecimal::add))
                            .as(ctx).isEqualByComparingTo(q.totalAmount());
                    assertThat(o.nightly().stream().map(n -> n.amount()).reduce(BigDecimal.ZERO, BigDecimal::add))
                            .as(ctx).isEqualByComparingTo(o.totalAmount());
                    // the first night of the offer is the calendar price of that night
                    assertThat(cal.available()).as(ctx).isTrue();
                    assertThat(cal.price().amount()).as(ctx).isEqualByComparingTo(o.nightly().get(0).amount());
                    assertThat(q.nightly().get(0).amount()).as(ctx).isEqualByComparingTo(cal.price().amount());
                    compared++;
                }
            }
        }
        assertThat(compared).isGreaterThan(20);
    }

    private boolean quoteFails(com.waylo.hotelservice.service.QuoteServiceImpl quotes, HotelResponse h, HotelRoomType rt,
                               RatePlan rp, int rooms, int adults, List<Integer> ages) {
        try {
            quotes.createQuote(new com.waylo.hotelservice.dto.QuoteCreateRequest(h.id(), rt.getId(), rp.getId(),
                    TODAY, TODAY.plusDays(2), rooms, adults, ages), UUID.randomUUID());
            return false;
        } catch (com.waylo.hotelservice.exception.BusinessRuleException e) {
            return true;
        }
    }

    private com.waylo.hotelservice.service.QuoteServiceImpl quoteOver(HotelResponse h, HotelRoomType rt, RatePlan rp) {
        HotelRepository hotels = mock(HotelRepository.class);
        HotelRoomTypeRepository rtRepo = mock(HotelRoomTypeRepository.class);
        RatePlanRepository rpRepo = mock(RatePlanRepository.class);
        DailyInventoryRepository invRepo = mock(DailyInventoryRepository.class);
        DailyRateRepository rateRepo = mock(DailyRateRepository.class);
        com.waylo.hotelservice.repository.HotelQuoteRepository quoteRepo =
                mock(com.waylo.hotelservice.repository.HotelQuoteRepository.class);
        AuthAccessClient auth = mock(AuthAccessClient.class);
        Hotel entity = new Hotel();
        entity.setId(h.id());
        entity.setOrganizationId(orgId);
        entity.setActive(true);
        entity.setPublicationStatus(PublicationStatus.PUBLISHED);
        when(hotels.findById(h.id())).thenReturn(Optional.of(entity));
        when(auth.activeOrganizationIds()).thenReturn(List.of(orgId));
        when(rtRepo.findById(rt.getId())).thenReturn(Optional.of(rt));
        when(rpRepo.findById(rp.getId())).thenReturn(Optional.of(rp));
        when(invRepo.findByHotelIdAndRoomTypeIdAndStayDateBetween(eq(h.id()), eq(rt.getId()), any(), any()))
                .thenAnswer(inv -> {
                    LocalDate a = inv.getArgument(2), b = inv.getArgument(3);
                    return inventory.stream().filter(d -> !d.getStayDate().isBefore(a) && !d.getStayDate().isAfter(b)).toList();
                });
        when(rateRepo.findByHotelIdAndDateRange(eq(h.id()), any(), any(), eq(rt.getId()), eq(rp.getId())))
                .thenAnswer(inv -> {
                    LocalDate a = inv.getArgument(1), b = inv.getArgument(2);
                    return rates.stream().filter(d -> !d.getStayDate().isBefore(a) && !d.getStayDate().isAfter(b)).toList();
                });
        when(quoteRepo.save(any())).thenAnswer(inv -> {
            com.waylo.hotelservice.domain.HotelQuote q = inv.getArgument(0);
            q.setId(UUID.randomUUID());
            return q;
        });
        return new com.waylo.hotelservice.service.QuoteServiceImpl(hotels, rtRepo, rpRepo, rateRepo, invRepo, quoteRepo,
                auth, CLOCK, resolver, mock(com.waylo.hotelservice.documents.ExpiredCertificateHotelIdsCache.class));
    }

    /** A real AvailabilityServiceImpl whose repositories answer from the same in-memory rows. */
    private AvailabilityServiceImpl availabilityOver(HotelResponse h) {
        HotelRepository hotels = mock(HotelRepository.class);
        HotelRoomTypeRepository rtRepo = mock(HotelRoomTypeRepository.class);
        RatePlanRepository rpRepo = mock(RatePlanRepository.class);
        DailyInventoryRepository invRepo = mock(DailyInventoryRepository.class);
        DailyRateRepository rateRepo = mock(DailyRateRepository.class);
        AuthAccessClient auth = mock(AuthAccessClient.class);
        Hotel entity = new Hotel();
        entity.setId(h.id());
        entity.setOrganizationId(orgId);
        entity.setActive(true);
        entity.setPublicationStatus(PublicationStatus.PUBLISHED);
        when(hotels.findById(h.id())).thenReturn(Optional.of(entity));
        when(auth.activeOrganizationIds()).thenReturn(List.of(orgId));
        when(rtRepo.findByHotelIdAndStatusOrderByNameAsc(h.id(), CatalogStatus.ACTIVE)).thenAnswer(inv ->
                roomTypes.stream().filter(r -> r.getStatus() == CatalogStatus.ACTIVE).toList());
        when(rpRepo.findByHotelIdAndStatusOrderByNameAsc(h.id(), CatalogStatus.ACTIVE)).thenAnswer(inv ->
                ratePlans.stream().filter(p -> p.getStatus() == CatalogStatus.ACTIVE).toList());
        when(invRepo.findByHotelIdAndStayDateBetween(eq(h.id()), any(), any())).thenAnswer(inv -> {
            LocalDate a = inv.getArgument(1), b = inv.getArgument(2);
            return inventory.stream().filter(d -> !d.getStayDate().isBefore(a) && !d.getStayDate().isAfter(b)).toList();
        });
        when(rateRepo.findByHotelIdAndDateRange(eq(h.id()), any(), any(), isNull(), isNull())).thenAnswer(inv -> {
            LocalDate a = inv.getArgument(1), b = inv.getArgument(2);
            return rates.stream().filter(d -> !d.getStayDate().isBefore(a) && !d.getStayDate().isAfter(b)).toList();
        });
        return new AvailabilityServiceImpl(hotels, rtRepo, rpRepo, invRepo, rateRepo, auth, CLOCK, resolver,
                mock(com.waylo.hotelservice.documents.ExpiredCertificateHotelIdsCache.class));
    }

    @Test
    void amenityFilter_onlyMatchingHotels_andOnlyMatchingRoomTypesArePriced() {
        HotelResponse withSea = hotel("Deniz", 4, orgId);
        HotelResponse without = hotel("Kara", 4, orgId);
        sellable(withSea, TODAY, "100.00");
        sellable(withSea, TODAY, "300.00");
        HotelRoomType seaRoom = roomTypes.get(1);
        sellable(without, TODAY, "50.00");
        var match = new com.waylo.hotelservice.amenity.AmenityMatch(Set.of(withSea.id()),
                Map.of(withSea.id(), Set.of(seaRoom.getId())));
        when(hotelService.searchAmong(Set.of(withSea.id()), "istanbul", null, null)).thenReturn(List.of(withSea));

        DiscoveryPage page = service.discover("istanbul", null, null, null, null, null, null, null, null, null, null, match);

        assertThat(page.total()).isEqualTo(1);
        assertThat(page.items().get(0).id()).isEqualTo(withSea.id());
        assertThat(page.items().get(0).fromPrice().amount()).isEqualByComparingTo("300.00");
        verify(hotelService, never()).search(any(), any(), any());
    }


    // ---- D141 cheapest stay per city ---------------------------------------------------------------------

    @Test
    void cheapestStayPerCityNeedsOneRoomTypeAndPlanForEveryNight() {
        HotelResponse a = hotel("A", 3, orgId);
        HotelResponse b = hotel("B", 4, orgId);
        when(hotelService.search(null, null, null)).thenReturn(List.of(a, b));
        LocalDate in = TODAY.plusDays(10);
        HotelRoomType ra = roomType(a.id(), 2, 0, 2);
        RatePlan pa = ratePlan(a.id(), CatalogStatus.ACTIVE);
        for (int i = 0; i < 3; i++) { stock(ra, in.plusDays(i), 2, 0, false); rate(ra, pa, in.plusDays(i), 2, "1000.00", "TRY"); }
        HotelRoomType rb = roomType(b.id(), 2, 0, 2);
        RatePlan pb = ratePlan(b.id(), CatalogStatus.ACTIVE);
        // B is cheaper per night but has no stock on the last night: not bookable for the stay
        for (int i = 0; i < 2; i++) { stock(rb, in.plusDays(i), 2, 0, false); rate(rb, pb, in.plusDays(i), 2, "500.00", "TRY"); }
        CityStayService cs = new CityStayService(hotelService, repository, resolver, CLOCK);
        List<CityStayService.CityStay> out = cs.cheapestStays(in, in.plusDays(3), 2, null);
        assertThat(out).hasSize(1);
        assertThat(out.get(0).hotelId()).isEqualTo(a.id());
        assertThat(out.get(0).nights()).isEqualTo(3);
        assertThat(out.get(0).total().amount()).isEqualByComparingTo("3000.00");
        assertThatThrownBy(() -> cs.cheapestStays(in, in.plusDays(31), 2, null)).extracting("code").isEqualTo("INVALID_DATES");
        assertThatThrownBy(() -> cs.cheapestStays(TODAY.plusDays(331), TODAY.plusDays(332), 2, null)).extracting("code").isEqualTo("INVALID_DATES");
    }
}
