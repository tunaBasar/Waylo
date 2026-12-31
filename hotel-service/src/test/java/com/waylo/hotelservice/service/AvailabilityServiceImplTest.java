package com.waylo.hotelservice.service;

import com.waylo.hotelservice.client.AuthAccessClient;
import com.waylo.hotelservice.domain.CatalogStatus;
import com.waylo.hotelservice.domain.CancellationPolicy;
import com.waylo.hotelservice.domain.DailyInventory;
import com.waylo.hotelservice.domain.DailyRate;
import com.waylo.hotelservice.domain.Hotel;
import com.waylo.hotelservice.domain.HotelRoomType;
import com.waylo.hotelservice.domain.RatePlan;
import com.waylo.hotelservice.dto.AvailabilityResponse;
import com.waylo.hotelservice.exception.BusinessRuleException;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.repository.DailyInventoryRepository;
import com.waylo.hotelservice.repository.DailyRateRepository;
import com.waylo.hotelservice.repository.HotelRepository;
import com.waylo.hotelservice.repository.HotelRoomTypeRepository;
import com.waylo.hotelservice.repository.RatePlanRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Captor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class AvailabilityServiceImplTest {

    @Mock
    private HotelRepository hotelRepository;

    @Mock
    private HotelRoomTypeRepository roomTypeRepository;

    @Mock
    private RatePlanRepository ratePlanRepository;

    @Mock
    private DailyInventoryRepository dailyInventoryRepository;

    @Mock
    private DailyRateRepository dailyRateRepository;

    @Mock
    private AuthAccessClient authAccessClient;

    @Mock
    private Clock clock;

    @Mock
    private com.waylo.hotelservice.documents.ExpiredCertificateHotelIdsCache expiredCertificates;

    @Captor
    private ArgumentCaptor<LocalDate> dateCaptor;

    @Spy
    private OccupancyRateResolver rateResolver = new OccupancyRateResolver();

    @InjectMocks
    private AvailabilityServiceImpl availabilityService;

    private final UUID hotelId = UUID.randomUUID();
    private final UUID orgId = UUID.randomUUID();
    private final UUID roomTypeId = UUID.randomUUID();
    private final UUID ratePlanId = UUID.randomUUID();
    private final LocalDate checkIn = LocalDate.of(2026, 12, 1);
    private final LocalDate checkOut = LocalDate.of(2026, 12, 3);
    private final Instant now = Instant.parse("2026-10-01T00:00:00Z");

    @BeforeEach
    void setUp() {
        when(clock.instant()).thenReturn(now);
        when(clock.getZone()).thenReturn(ZoneId.systemDefault());
        lenient().when(authAccessClient.activeOrganizationIds()).thenReturn(List.of(orgId));
    }

    private Hotel buildHotel(UUID id, boolean active) {
        Hotel hotel = new Hotel();
        hotel.setId(id);
        hotel.setName("Test Hotel");
        hotel.setCity("Istanbul");
        hotel.setCountry("Turkey");
        hotel.setAddress("123 Main St");
        hotel.setStarRating(4);
        hotel.setDescription("Test");
        hotel.setActive(active);
        hotel.setPublicationStatus(com.waylo.hotelservice.domain.PublicationStatus.PUBLISHED);
        hotel.setOrganizationId(orgId);
        hotel.setLatitude(BigDecimal.valueOf(41.0));
        hotel.setLongitude(BigDecimal.valueOf(29.0));
        return hotel;
    }

    private HotelRoomType buildRoomType(UUID id, int maxAdults, int maxOccupancy, int maxChildren) {
        HotelRoomType rt = new HotelRoomType();
        rt.setId(id);
        rt.setHotelId(hotelId);
        rt.setCode("DT");
        rt.setName("Double Room");
        rt.setMaxAdults(maxAdults);
        rt.setMaxOccupancy(maxOccupancy);
        rt.setMaxChildren(maxChildren);
        rt.setStatus(CatalogStatus.ACTIVE);
        return rt;
    }

    private RatePlan buildRatePlan(UUID id) {
        RatePlan rp = new RatePlan();
        rp.setId(id);
        rp.setHotelId(hotelId);
        rp.setCode("RK");
        rp.setName("Rate Plan");
        rp.setMealPlan(com.waylo.hotelservice.domain.MealPlan.BREAKFAST);
        rp.setCancellationPolicy(com.waylo.hotelservice.domain.CancellationPolicy.FREE_CANCELLATION);
        rp.setFreeCancellationDaysBefore(1);
        rp.setStatus(CatalogStatus.ACTIVE);
        return rp;
    }

    private DailyRate buildDailyRate(UUID hotelId, UUID roomTypeId, UUID ratePlanId,
                                     LocalDate date, int occupancy, BigDecimal amount) {
        DailyRate dr = new DailyRate();
        dr.setHotelId(hotelId);
        dr.setRoomTypeId(roomTypeId);
        dr.setRatePlanId(ratePlanId);
        dr.setStayDate(date);
        dr.setOccupancy(occupancy);
        dr.setAmount(amount);
        dr.setCurrency("USD");
        return dr;
    }

    private DailyInventory buildDailyInventory(UUID hotelId, UUID roomTypeId, LocalDate date,
                                                int available, boolean stopSell) {
        DailyInventory di = new DailyInventory();
        di.setHotelId(hotelId);
        di.setRoomTypeId(roomTypeId);
        di.setStayDate(date);
        di.setAllotment(available);
        di.setStopSell(stopSell);
        return di;
    }

    private DailyRate buildDailyRateWithCurrency(UUID hotelId, UUID roomTypeId, UUID ratePlanId,
                                                 LocalDate date, int occupancy, BigDecimal amount, String currency) {
        DailyRate dr = new DailyRate();
        dr.setHotelId(hotelId);
        dr.setRoomTypeId(roomTypeId);
        dr.setRatePlanId(ratePlanId);
        dr.setStayDate(date);
        dr.setOccupancy(occupancy);
        dr.setAmount(amount);
        dr.setCurrency(currency);
        return dr;
    }

    // === Regression tests for root-flagged bugs ===

    @Test
    void inventoryQueryUsesCorrectMethodNotWithNull() {
        // Regression: must call findByHotelIdAndStayDateBetween (not findByHotelIdAndRoomTypeIdAndStayDateBetween with null)
        Hotel hotel = buildHotel(hotelId, true);
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 4, 2);
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        LocalDate lastNight = checkOut.minusDays(1);
        availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        // Verify the correct repo method was called (not the broken one with null roomTypeId)
        verify(dailyInventoryRepository).findByHotelIdAndStayDateBetween(eq(hotelId), eq(checkIn), eq(lastNight));
        // Verify the broken method was NOT called
        verify(dailyInventoryRepository, never())
                .findByHotelIdAndRoomTypeIdAndStayDateBetween(any(), isNull(), any(), any());
    }

    @Test
    void inventoryQueryActualDataReturned() {
        // Regression: verify actual repo data is used (not empty results from broken null query)
        Hotel hotel = buildHotel(hotelId, true);
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 4, 2);
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        LocalDate lastNight = checkOut.minusDays(1);
        List<DailyInventory> inventories = List.of(
                buildDailyInventory(hotelId, roomTypeId, checkIn, 5, false),
                buildDailyInventory(hotelId, roomTypeId, lastNight, 5, false)
        );
        List<DailyRate> rates = List.of(
                buildDailyRate(hotelId, roomTypeId, ratePlanId, checkIn, 2, BigDecimal.valueOf(100)),
                buildDailyRate(hotelId, roomTypeId, ratePlanId, lastNight, 2, BigDecimal.valueOf(100))
        );

        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(hotelId, checkIn, lastNight))
                .thenReturn(inventories);
        when(dailyRateRepository.findByHotelIdAndDateRange(hotelId, checkIn, lastNight, null, null))
                .thenReturn(rates);

        AvailabilityResponse response = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(response.offers()).hasSize(1);
        assertThat(response.offers().get(0).totalAmount()).isEqualByComparingTo(BigDecimal.valueOf(200));
    }

    @Test
    void childrenAgeExceedsMaxChildren_skipsRoomType() {
        // Regression: must check ages.size() > maxChildren, not just adults/total occupancy
        Hotel hotel = buildHotel(hotelId, true);
        // Room allows max 1 child but request has 2 children
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 4, 1);
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        AvailabilityResponse response = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of(5, 6));

        // Should have zero offers because children (2) > maxChildren (1)
        assertThat(response.offers()).isEmpty();
    }

    @Test
    void mixedCurrencyMarksOfferNotSellable() {
        // Regression: mixed currency should mark sellable=false, not throw
        Hotel hotel = buildHotel(hotelId, true);
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 4, 2);
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        LocalDate lastNight = checkOut.minusDays(1);
        List<DailyInventory> inventories = List.of(
                buildDailyInventory(hotelId, roomTypeId, checkIn, 5, false),
                buildDailyInventory(hotelId, roomTypeId, lastNight, 5, false)
        );
        List<DailyRate> rates = List.of(
                buildDailyRate(hotelId, roomTypeId, ratePlanId, checkIn, 2, BigDecimal.valueOf(100)),
                buildDailyRateWithCurrency(hotelId, roomTypeId, ratePlanId, lastNight, 2, BigDecimal.valueOf(110), "EUR")
        );

        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(hotelId, checkIn, lastNight))
                .thenReturn(inventories);
        when(dailyRateRepository.findByHotelIdAndDateRange(hotelId, checkIn, lastNight, null, null))
                .thenReturn(rates);

        // Should NOT throw on mixed currency - should return empty offers
        AvailabilityResponse response = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(response.offers()).isEmpty();
    }

    @Test
    void inactiveHotel_throws() {
        Hotel hotel = buildHotel(hotelId, false);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));

        assertThatThrownBy(() -> availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of()))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("Hotel is not bookable");
    }

    @Test
    void hotelNotFound_throws() {
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of()))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessageContaining("Hotel");
    }

    @Test
    void checkInInPast_throws() {
        Hotel hotel = buildHotel(hotelId, true);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));

        assertThatThrownBy(() -> availabilityService.getAvailability(hotelId, LocalDate.of(2020, 1, 1), LocalDate.of(2020, 1, 2), 1, 1, List.of()))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("checkIn cannot be in the past");
    }

    @Test
    void occupancyExceedsMaxOccupancy_skipsRoomType() {
        Hotel hotel = buildHotel(hotelId, true);
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 2, 5); // max occupancy 2
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        AvailabilityResponse response = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(response.offers()).isEmpty();
    }

    @Test
    void adultsExceedsMaxAdults_skipsRoomType() {
        Hotel hotel = buildHotel(hotelId, true);
        HotelRoomType rt = buildRoomType(roomTypeId, 1, 4, 3); // max adults 1
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        AvailabilityResponse response = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(response.offers()).isEmpty();
    }

    @Test
    void stopSellOnAnyNight_marksNotSellable() {
        Hotel hotel = buildHotel(hotelId, true);
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 4, 2);
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        LocalDate lastNight = checkOut.minusDays(1);
        List<DailyInventory> inventories = List.of(
                buildDailyInventory(hotelId, roomTypeId, checkIn, 5, false),
                buildDailyInventory(hotelId, roomTypeId, lastNight, 5, true) // stopSell on last night
        );
        List<DailyRate> rates = List.of(
                buildDailyRate(hotelId, roomTypeId, ratePlanId, checkIn, 2, BigDecimal.valueOf(100)),
                buildDailyRate(hotelId, roomTypeId, ratePlanId, lastNight, 2, BigDecimal.valueOf(100))
        );

        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(hotelId, checkIn, lastNight))
                .thenReturn(inventories);
        when(dailyRateRepository.findByHotelIdAndDateRange(hotelId, checkIn, lastNight, null, null))
                .thenReturn(rates);

        AvailabilityResponse response = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(response.offers()).isEmpty();
    }

    @Test
    void insufficientInventory_marksNotSellable() {
        Hotel hotel = buildHotel(hotelId, true);
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 4, 2);
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        LocalDate lastNight = checkOut.minusDays(1);
        List<DailyInventory> inventories = List.of(
                buildDailyInventory(hotelId, roomTypeId, checkIn, 0, false), // 0 available
                buildDailyInventory(hotelId, roomTypeId, lastNight, 5, false)
        );
        List<DailyRate> rates = List.of(
                buildDailyRate(hotelId, roomTypeId, ratePlanId, checkIn, 2, BigDecimal.valueOf(100)),
                buildDailyRate(hotelId, roomTypeId, ratePlanId, lastNight, 2, BigDecimal.valueOf(100))
        );

        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(hotelId, checkIn, lastNight))
                .thenReturn(inventories);
        when(dailyRateRepository.findByHotelIdAndDateRange(hotelId, checkIn, lastNight, null, null))
                .thenReturn(rates);

        AvailabilityResponse response = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(response.offers()).isEmpty();
    }

    @Test
    void noRateOnAnyNight_marksNotSellable() {
        Hotel hotel = buildHotel(hotelId, true);
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 4, 2);
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        LocalDate lastNight = checkOut.minusDays(1);
        List<DailyInventory> inventories = List.of(
                buildDailyInventory(hotelId, roomTypeId, checkIn, 5, false),
                buildDailyInventory(hotelId, roomTypeId, lastNight, 5, false)
        );
        // No rates returned
        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(hotelId, checkIn, lastNight))
                .thenReturn(inventories);
        when(dailyRateRepository.findByHotelIdAndDateRange(hotelId, checkIn, lastNight, null, null))
                .thenReturn(List.of());

        AvailabilityResponse response = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(response.offers()).isEmpty();
    }

    @Test
    void validRequest_returnsOffer() {
        Hotel hotel = buildHotel(hotelId, true);
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 4, 2);
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        LocalDate lastNight = checkOut.minusDays(1);
        List<DailyInventory> inventories = List.of(
                buildDailyInventory(hotelId, roomTypeId, checkIn, 5, false),
                buildDailyInventory(hotelId, roomTypeId, lastNight, 5, false)
        );
        List<DailyRate> rates = List.of(
                buildDailyRate(hotelId, roomTypeId, ratePlanId, checkIn, 2, BigDecimal.valueOf(100)),
                buildDailyRate(hotelId, roomTypeId, ratePlanId, lastNight, 2, BigDecimal.valueOf(100))
        );

        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(hotelId, checkIn, lastNight))
                .thenReturn(inventories);
        when(dailyRateRepository.findByHotelIdAndDateRange(hotelId, checkIn, lastNight, null, null))
                .thenReturn(rates);

        AvailabilityResponse response = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(response.offers()).hasSize(1);
        assertThat(response.offers().get(0).totalAmount()).isEqualByComparingTo(BigDecimal.valueOf(200));
        assertThat(response.offers().get(0).nights()).isEqualTo(2);
        assertThat(response.offers().get(0).rooms()).isEqualTo(1);
        assertThat(response.offers().get(0).occupancy()).isEqualTo(2);
        assertThat(response.offers().get(0).currency()).isEqualTo("USD");
    }

    @Test
    void multipleRoomTypes_returnsAllMatching() {
        Hotel hotel = buildHotel(hotelId, true);
        HotelRoomType rt1 = buildRoomType(UUID.randomUUID(), 2, 4, 2);
        HotelRoomType rt2 = buildRoomType(UUID.randomUUID(), 4, 6, 2);
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt1, rt2));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        LocalDate lastNight = checkOut.minusDays(1);
        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(hotelId, checkIn, lastNight))
                .thenReturn(List.of(
                        buildDailyInventory(hotelId, rt1.getId(), checkIn, 5, false),
                        buildDailyInventory(hotelId, rt1.getId(), lastNight, 5, false),
                        buildDailyInventory(hotelId, rt2.getId(), checkIn, 5, false),
                        buildDailyInventory(hotelId, rt2.getId(), lastNight, 5, false)
                ));
        when(dailyRateRepository.findByHotelIdAndDateRange(hotelId, checkIn, lastNight, null, null))
                .thenReturn(List.of(
                        buildDailyRate(hotelId, rt1.getId(), ratePlanId, checkIn, 2, BigDecimal.valueOf(100)),
                        buildDailyRate(hotelId, rt1.getId(), ratePlanId, lastNight, 2, BigDecimal.valueOf(100)),
                        buildDailyRate(hotelId, rt2.getId(), ratePlanId, checkIn, 2, BigDecimal.valueOf(120)),
                        buildDailyRate(hotelId, rt2.getId(), ratePlanId, lastNight, 2, BigDecimal.valueOf(120))
                ));

        AvailabilityResponse response = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(response.offers()).hasSize(2);
    }

    @Test
    void roomsGreaterThan1_oneAdultPerRoom_sumsTheRooms() {
        Hotel hotel = buildHotel(hotelId, true);
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 4, 2);
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        LocalDate lastNight = checkOut.minusDays(1);
        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(hotelId, checkIn, lastNight))
                .thenReturn(List.of(
                        buildDailyInventory(hotelId, roomTypeId, checkIn, 5, false),
                        buildDailyInventory(hotelId, roomTypeId, lastNight, 5, false)
                ));
        when(dailyRateRepository.findByHotelIdAndDateRange(hotelId, checkIn, lastNight, null, null))
                .thenReturn(List.of(
                        buildDailyRate(hotelId, roomTypeId, ratePlanId, checkIn, 2, BigDecimal.valueOf(100)),
                        buildDailyRate(hotelId, roomTypeId, ratePlanId, lastNight, 2, BigDecimal.valueOf(100))
                ));

        AvailabilityResponse response = availabilityService.getAvailability(hotelId, checkIn, checkOut, 3, 3, List.of());

        // 3 rooms (1 adult each, priced with the 2-person row) * 2 nights * 100 = 600
        assertThat(response.offers()).hasSize(1);
        assertThat(response.offers().get(0).totalAmount()).isEqualByComparingTo(BigDecimal.valueOf(600));
        assertThat(response.offers().get(0).rooms()).isEqualTo(3);
    }

    @Test
    void childrenAgesIncludedInOccupancy() {
        Hotel hotel = buildHotel(hotelId, true);
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 5, 3); // maxOccupancy 5
        RatePlan rp = buildRatePlan(ratePlanId);

        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));

        LocalDate lastNight = checkOut.minusDays(1);
        // Rate for occupancy 4 (2 adults + 2 children)
        List<DailyRate> rates = List.of(
                buildDailyRate(hotelId, roomTypeId, ratePlanId, checkIn, 4, BigDecimal.valueOf(150)),
                buildDailyRate(hotelId, roomTypeId, ratePlanId, lastNight, 4, BigDecimal.valueOf(150))
        );

        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(hotelId, checkIn, lastNight))
                .thenReturn(List.of(
                        buildDailyInventory(hotelId, roomTypeId, checkIn, 5, false),
                        buildDailyInventory(hotelId, roomTypeId, lastNight, 5, false)
                ));
        when(dailyRateRepository.findByHotelIdAndDateRange(hotelId, checkIn, lastNight, null, null))
                .thenReturn(rates);

        AvailabilityResponse response = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of(5, 6));

        assertThat(response.offers()).hasSize(1);
        assertThat(response.offers().get(0).occupancy()).isEqualTo(4); // 2 adults + 2 children
        assertThat(response.offers().get(0).totalAmount()).isEqualByComparingTo(BigDecimal.valueOf(300)); // 150 * 2 nights
    }

    @Test
    void inactiveOrg_throws() {
        Hotel hotel = buildHotel(hotelId, true);
        UUID inactiveOrgId = UUID.randomUUID();
        hotel.setOrganizationId(inactiveOrgId);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(authAccessClient.activeOrganizationIds()).thenReturn(List.of(orgId)); // inactiveOrgId NOT included - triggers "not active"

        assertThatThrownBy(() -> availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 1, List.of()))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("organization is not active");
    }

    @Test
    void authClientUnavailable_throws() {
        Hotel hotel = buildHotel(hotelId, true);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(authAccessClient.activeOrganizationIds()).thenThrow(new RuntimeException("auth-service down"));

        assertThatThrownBy(() -> availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 1, List.of()))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("Authorization service unavailable");
    }

    @Test
    void invalidRooms_throws() {
        Hotel hotel = buildHotel(hotelId, true);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));

        assertThatThrownBy(() -> availabilityService.getAvailability(hotelId, checkIn, checkOut, 0, 1, List.of()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("rooms must be between 1 and 10");
    }

    @Test
    void invalidAdults_throws() {
        Hotel hotel = buildHotel(hotelId, true);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));

        assertThatThrownBy(() -> availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 0, List.of()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("adults must be between 1 and 20");
    }

    @Test
    void invalidChildrenAge_throws() {
        Hotel hotel = buildHotel(hotelId, true);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));

        assertThatThrownBy(() -> availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 1, List.of(18)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("between 0 and 17");
    }

    @Test
    void checkOutNotAfterCheckIn_throws() {
        Hotel hotel = buildHotel(hotelId, true);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));

        assertThatThrownBy(() -> availabilityService.getAvailability(hotelId, checkOut, checkIn, 1, 1, List.of()))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("checkOut must be after checkIn");
    }

    @Test
    void nightsExceed30_throws() {
        Hotel hotel = buildHotel(hotelId, true);
        LocalDate farFuture = LocalDate.of(2027, 1, 5); // 35 nights from checkIn
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));

        assertThatThrownBy(() -> availabilityService.getAvailability(hotelId, checkIn, farFuture, 1, 1, List.of()))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("30 nights");
    }

    @Test
    void nonPublishedHotel_isNotBookable_forEveryStatus() {
        for (com.waylo.hotelservice.domain.PublicationStatus status : com.waylo.hotelservice.domain.PublicationStatus.values()) {
            if (status == com.waylo.hotelservice.domain.PublicationStatus.PUBLISHED) continue;
            Hotel hotel = buildHotel(hotelId, true);
            hotel.setPublicationStatus(status);
            when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));

            assertThatThrownBy(() -> availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of()))
                    .as(status.name())
                    .isInstanceOf(BusinessRuleException.class)
                    .hasMessageContaining("Hotel is not bookable");
        }
    }

    // === Empty-result explanations ===

    private void stubCatalog(HotelRoomType rt, RatePlan rp) {
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(buildHotel(hotelId, true)));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rt));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(rp));
    }

    @Test
    void emptyReason_noStock_reportsFirstUnstockedNight() {
        stubCatalog(buildRoomType(roomTypeId, 2, 4, 2), buildRatePlan(ratePlanId));
        LocalDate lastNight = checkOut.minusDays(1);
        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(eq(hotelId), any(), any()))
                .thenReturn(List.of(buildDailyInventory(hotelId, roomTypeId, checkIn, 5, false)));

        AvailabilityResponse r = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(r.offers()).isEmpty();
        assertThat(r.emptyReason().code()).isEqualTo("NO_STOCK");
        assertThat(r.emptyReason().date()).isEqualTo(lastNight);
    }

    @Test
    void emptyReason_noPriceForOccupancy() {
        stubCatalog(buildRoomType(roomTypeId, 2, 4, 2), buildRatePlan(ratePlanId));
        LocalDate lastNight = checkOut.minusDays(1);
        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(eq(hotelId), any(), any()))
                .thenReturn(List.of(
                        buildDailyInventory(hotelId, roomTypeId, checkIn, 5, false),
                        buildDailyInventory(hotelId, roomTypeId, lastNight, 5, false)));
        // Only priced for 1 guest, request is for 2
        when(dailyRateRepository.findByHotelIdAndDateRange(eq(hotelId), any(), any(), any(), any()))
                .thenReturn(List.of(buildDailyRate(hotelId, roomTypeId, ratePlanId, checkIn, 1, BigDecimal.TEN)));

        AvailabilityResponse r = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(r.emptyReason().code()).isEqualTo("NO_PRICE_FOR_OCCUPANCY");
        assertThat(r.emptyReason().date()).isEqualTo(checkIn);
        assertThat(r.nextAvailableCheckIn()).isNull();
    }

    @Test
    void oneAdult_findsOfferWhenOnlyOccupancyTwoIsPriced() {
        stubCatalog(buildRoomType(roomTypeId, 2, 2, 0), buildRatePlan(ratePlanId));
        LocalDate lastNight = checkOut.minusDays(1);
        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(eq(hotelId), any(), any()))
                .thenReturn(List.of(
                        buildDailyInventory(hotelId, roomTypeId, checkIn, 5, false),
                        buildDailyInventory(hotelId, roomTypeId, lastNight, 5, false)));
        when(dailyRateRepository.findByHotelIdAndDateRange(eq(hotelId), any(), any(), any(), any()))
                .thenReturn(List.of(
                        buildDailyRate(hotelId, roomTypeId, ratePlanId, checkIn, 2, BigDecimal.valueOf(100)),
                        buildDailyRate(hotelId, roomTypeId, ratePlanId, lastNight, 2, BigDecimal.valueOf(100))));

        AvailabilityResponse r = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 1, List.of());

        assertThat(r.offers()).hasSize(1);
        assertThat(r.offers().get(0).totalAmount()).isEqualByComparingTo("200");
        assertThat(r.offers().get(0).occupancy()).isEqualTo(1);
    }

    @Test
    void emptyReason_noRoomTypeForGroup() {
        stubCatalog(buildRoomType(roomTypeId, 2, 2, 0), buildRatePlan(ratePlanId));

        AvailabilityResponse r = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 3, List.of());

        assertThat(r.emptyReason().code()).isEqualTo("NO_ROOM_TYPE_FOR_GROUP");
        assertThat(r.emptyReason().date()).isNull();
        assertThat(r.nextAvailableCheckIn()).isNull();
    }

    @Test
    void emptyReason_noRoomTypeForGroup_tellsLargestRoomAndFreeRooms() {
        stubCatalog(buildRoomType(roomTypeId, 2, 3, 1), buildRatePlan(ratePlanId));
        LocalDate lastNight = checkOut.minusDays(1);
        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(eq(hotelId), any(), any()))
                .thenReturn(List.of(
                        buildDailyInventory(hotelId, roomTypeId, checkIn, 5, false),
                        buildDailyInventory(hotelId, roomTypeId, lastNight, 2, false)));

        AvailabilityResponse r = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 20, List.of());

        assertThat(r.emptyReason().code()).isEqualTo("NO_ROOM_TYPE_FOR_GROUP");
        assertThat(r.emptyReason().roomsNeeded()).isEqualTo(10);
        assertThat(r.emptyReason().largestRoomGuests()).isEqualTo(3);
        assertThat(r.emptyReason().freeRooms()).isEqualTo(2);
    }

    @Test
    void nextAvailableCheckIn_foundWithinSixtyDays() {
        stubCatalog(buildRoomType(roomTypeId, 2, 4, 2), buildRatePlan(ratePlanId));
        LocalDate freeFrom = checkIn.plusDays(5);
        List<DailyInventory> inv = List.of(
                buildDailyInventory(hotelId, roomTypeId, freeFrom, 5, false),
                buildDailyInventory(hotelId, roomTypeId, freeFrom.plusDays(1), 5, false));
        List<DailyRate> rates = List.of(
                buildDailyRate(hotelId, roomTypeId, ratePlanId, freeFrom, 2, BigDecimal.TEN),
                buildDailyRate(hotelId, roomTypeId, ratePlanId, freeFrom.plusDays(1), 2, BigDecimal.TEN));
        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(eq(hotelId), any(), any())).thenReturn(inv);
        when(dailyRateRepository.findByHotelIdAndDateRange(eq(hotelId), any(), any(), any(), any())).thenReturn(rates);

        AvailabilityResponse r = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(r.offers()).isEmpty();
        assertThat(r.emptyReason().code()).isEqualTo("NO_STOCK");
        assertThat(r.nextAvailableCheckIn()).isEqualTo(freeFrom);
    }

    @Test
    void nextAvailableCheckIn_ignoresDatesBeyondSixtyDays() {
        stubCatalog(buildRoomType(roomTypeId, 2, 4, 2), buildRatePlan(ratePlanId));
        LocalDate far = checkIn.plusDays(61);
        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(eq(hotelId), any(), any()))
                .thenReturn(List.of(buildDailyInventory(hotelId, roomTypeId, far, 5, false),
                        buildDailyInventory(hotelId, roomTypeId, far.plusDays(1), 5, false)));
        when(dailyRateRepository.findByHotelIdAndDateRange(eq(hotelId), any(), any(), any(), any()))
                .thenReturn(List.of(buildDailyRate(hotelId, roomTypeId, ratePlanId, far, 2, BigDecimal.TEN),
                        buildDailyRate(hotelId, roomTypeId, ratePlanId, far.plusDays(1), 2, BigDecimal.TEN)));

        AvailabilityResponse r = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of());

        assertThat(r.nextAvailableCheckIn()).isNull();
    }

    // === PERSONA-FIXES 13: several rooms, the group is spread over the rooms ===

    private void stubTwoNightStay(HotelRoomType rt, RatePlan rp, int stock, DailyRate... ratesPerNight) {
        stubCatalog(rt, rp);
        LocalDate lastNight = checkOut.minusDays(1);
        when(dailyInventoryRepository.findByHotelIdAndStayDateBetween(hotelId, checkIn, lastNight))
                .thenReturn(List.of(buildDailyInventory(hotelId, rt.getId(), checkIn, stock, false),
                        buildDailyInventory(hotelId, rt.getId(), lastNight, stock, false)));
        List<DailyRate> all = new java.util.ArrayList<>();
        for (DailyRate r : ratesPerNight) {
            all.add(buildDailyRate(hotelId, rt.getId(), rp.getId(), checkIn, r.getOccupancy(), r.getAmount()));
            all.add(buildDailyRate(hotelId, rt.getId(), rp.getId(), lastNight, r.getOccupancy(), r.getAmount()));
        }
        when(dailyRateRepository.findByHotelIdAndDateRange(hotelId, checkIn, lastNight, null, null)).thenReturn(all);
    }

    private static DailyRate row(int occupancy, int amount) {
        DailyRate r = new DailyRate();
        r.setOccupancy(occupancy);
        r.setAmount(BigDecimal.valueOf(amount));
        return r;
    }

    @Test
    void twoRoomsFourAdults_isTwoTimesTheTwoPersonRate_notTwoTimesTheFourPersonRate() {
        HotelRoomType rt = buildRoomType(roomTypeId, 4, 4, 2);
        stubTwoNightStay(rt, buildRatePlan(ratePlanId), 5, row(2, 100), row(3, 140), row(4, 181));

        AvailabilityResponse r = availabilityService.getAvailability(hotelId, checkIn, checkOut, 2, 4, List.of());

        var offer = r.offers().get(0);
        assertThat(offer.roomGuests()).containsExactly(
                new com.waylo.hotelservice.dto.RoomGuestsResponse(2, 0), new com.waylo.hotelservice.dto.RoomGuestsResponse(2, 0));
        assertThat(offer.occupancy()).isEqualTo(4);
        assertThat(offer.nightly()).hasSize(2);
        assertThat(offer.nightly().get(0).amount()).isEqualByComparingTo("200");
        assertThat(offer.nightly().get(1).amount()).isEqualByComparingTo("200");
        assertThat(offer.totalAmount()).isEqualByComparingTo("400");
        assertThat(offer.nightly().stream().map(n -> n.amount()).reduce(BigDecimal.ZERO, BigDecimal::add))
                .isEqualByComparingTo(offer.totalAmount());
    }

    @Test
    void twoRoomsFiveAdults_isRateOfThreePlusRateOfTwo() {
        HotelRoomType rt = buildRoomType(roomTypeId, 4, 4, 2);
        stubTwoNightStay(rt, buildRatePlan(ratePlanId), 5, row(2, 100), row(3, 140), row(4, 181));

        var offer = availabilityService.getAvailability(hotelId, checkIn, checkOut, 2, 5, List.of()).offers().get(0);

        assertThat(offer.roomGuests()).containsExactly(
                new com.waylo.hotelservice.dto.RoomGuestsResponse(3, 0), new com.waylo.hotelservice.dto.RoomGuestsResponse(2, 0));
        assertThat(offer.totalAmount()).isEqualByComparingTo("480");
        assertThat(offer.nightly().get(0).amount()).isEqualByComparingTo("240");
    }

    @Test
    void threeRoomsSixAdults_findsRoomsOfTwo() {
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 2, 0);
        stubTwoNightStay(rt, buildRatePlan(ratePlanId), 5, row(2, 100));

        AvailabilityResponse r = availabilityService.getAvailability(hotelId, checkIn, checkOut, 3, 6, List.of());

        assertThat(r.offers()).hasSize(1);
        assertThat(r.offers().get(0).totalAmount()).isEqualByComparingTo("600");
        assertThat(r.offers().get(0).rooms()).isEqualTo(3);
    }

    @Test
    void childrenAreSpreadOverTheRooms() {
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 3, 1);
        stubTwoNightStay(rt, buildRatePlan(ratePlanId), 5, row(2, 100), row(3, 130));

        var offer = availabilityService.getAvailability(hotelId, checkIn, checkOut, 2, 3, List.of(4, 9)).offers().get(0);

        // 3 adults (2,1), the children go to the emptiest rooms: (2,0)+(1,1) then (2,1)+(1,1)
        assertThat(offer.roomGuests()).containsExactly(
                new com.waylo.hotelservice.dto.RoomGuestsResponse(2, 1), new com.waylo.hotelservice.dto.RoomGuestsResponse(1, 1));
        assertThat(offer.occupancy()).isEqualTo(5);
        assertThat(offer.nightly().get(0).amount()).isEqualByComparingTo("230");
    }

    @Test
    void oneRoomStaysExactlyAsBefore() {
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 4, 2);
        stubTwoNightStay(rt, buildRatePlan(ratePlanId), 5, row(2, 100), row(4, 181));

        var offer = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of(3, 5)).offers().get(0);

        assertThat(offer.roomGuests()).containsExactly(new com.waylo.hotelservice.dto.RoomGuestsResponse(2, 2));
        assertThat(offer.nightly().get(0).amount()).isEqualByComparingTo("181");
        assertThat(offer.totalAmount()).isEqualByComparingTo("362");
    }

    @Test
    void moreRoomsThanAdults_isRefusedWithCodeAndTurkishText() {
        assertThatThrownBy(() -> availabilityService.getAvailability(hotelId, checkIn, checkOut, 3, 2, List.of()))
                .isInstanceOf(com.waylo.hotelservice.exception.RoomsExceedAdultsException.class)
                .hasMessage("Her odada en az bir yetişkin olmalı.")
                .extracting("code", "status").containsExactly("ROOMS_EXCEED_ADULTS", 400);
    }

    @Test
    void holdTakesRoomsUnitsOfStock_oneUnitLeftIsNotEnoughForTwoRooms() {
        HotelRoomType rt = buildRoomType(roomTypeId, 2, 2, 0);
        stubTwoNightStay(rt, buildRatePlan(ratePlanId), 1, row(2, 100));

        AvailabilityResponse r = availabilityService.getAvailability(hotelId, checkIn, checkOut, 2, 4, List.of());

        assertThat(r.offers()).isEmpty();
        assertThat(r.emptyReason().code()).isEqualTo("NO_STOCK");
    }

    @Test
    void roomsNeeded_isTheSmallestNumberOverTheHotelsRoomTypes() {
        HotelRoomType twin = buildRoomType(roomTypeId, 2, 2, 0);
        HotelRoomType family = buildRoomType(UUID.randomUUID(), 3, 4, 1);
        family.setName("Family");
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(buildHotel(hotelId, true)));
        when(roomTypeRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(twin, family));
        when(ratePlanRepository.findByHotelIdAndStatusOrderByNameAsc(eq(hotelId), eq(CatalogStatus.ACTIVE)))
                .thenReturn(List.of(buildRatePlan(ratePlanId)));

        var reason = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 7, List.of()).emptyReason();

        assertThat(reason.code()).isEqualTo("NO_ROOM_TYPE_FOR_GROUP");
        assertThat(reason.roomsNeeded()).isEqualTo(3);
        // 5 adults and 3 children do not fit 2 rooms, the family room takes them in 3
        var more = availabilityService.getAvailability(hotelId, checkIn, checkOut, 2, 5, List.of(3, 3, 3)).emptyReason();
        assertThat(more.code()).isEqualTo("NO_ROOM_TYPE_FOR_GROUP");
        assertThat(more.roomsNeeded()).isEqualTo(3);
    }

    @Test
    void roomsNeeded_isNullWhenNoNumberHelps() {
        HotelRoomType twin = buildRoomType(roomTypeId, 2, 2, 0);
        stubCatalog(twin, buildRatePlan(ratePlanId));

        var reason = availabilityService.getAvailability(hotelId, checkIn, checkOut, 1, 2, List.of(5)).emptyReason();

        assertThat(reason.code()).isEqualTo("NO_ROOM_TYPE_FOR_GROUP");
        assertThat(reason.roomsNeeded()).isNull();
        assertThat(reason.largestRoomGuests()).isEqualTo(2);
    }
}
