package com.waylo.flightseatinventoryservice.supplier;

import com.waylo.flightseatinventoryservice.client.AirportClient;
import com.waylo.flightseatinventoryservice.client.FlightClient;
import com.waylo.flightseatinventoryservice.domain.FlightSeat;
import com.waylo.flightseatinventoryservice.dto.AirportSummary;
import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.dto.FlightSummary;
import com.waylo.flightseatinventoryservice.exception.BadRequestException;
import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.repository.FlightSeatRepository;
import com.waylo.flightseatinventoryservice.repository.SeatHoldRepository;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FareDay;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightOffer;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.OfferSearch;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class FareCalendarServiceTest {

    /** 13:00 in Istanbul on 2026-11-01. */
    static final Instant NOW = Instant.parse("2026-11-01T10:00:00Z");
    static final ZoneId IST_ZONE = ZoneId.of("Europe/Istanbul");
    static final LocalDate TODAY = LocalDate.parse("2026-11-01");

    FlightSeatRepository seats = mock(FlightSeatRepository.class);
    SeatHoldRepository holds = mock(SeatHoldRepository.class);
    FlightClient flightClient = mock(FlightClient.class);
    AirportClient airportClient = mock(AirportClient.class);
    Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    InternalFlightSupplier supplier;
    FareCalendarService calendar;

    List<FlightSummary> flights = new ArrayList<>();
    List<FlightSeat> allSeats = new ArrayList<>();

    @BeforeEach
    void setUp() {
        supplier = new InternalFlightSupplier(seats, holds, flightClient, new OfferCodec("test-secret"), clock, 10, 15, 120, 75);
        calendar = new FareCalendarService(supplier, flightClient, airportClient, seats, clock);
        when(airportClient.getByIata("IST")).thenReturn(ApiResponse.of(new AirportSummary("IST", "Europe/Istanbul")));
        // flight-service window search: departures in [from, to)
        when(flightClient.searchWindow(anyString(), anyString(), anyString(), anyString())).thenAnswer(i -> {
            Instant from = Instant.parse(i.getArgument(2));
            Instant to = Instant.parse(i.getArgument(3));
            return ApiResponse.of(flights.stream()
                    .filter(f -> !f.departureTime().isBefore(from) && f.departureTime().isBefore(to)).toList());
        });
        // flight-service date search: the day in the departure airport time zone
        when(flightClient.search(anyString(), anyString(), anyString())).thenAnswer(i -> {
            LocalDate d = LocalDate.parse(i.getArgument(2));
            return ApiResponse.of(flights.stream()
                    .filter(f -> f.departureTime().atZone(IST_ZONE).toLocalDate().equals(d)).toList());
        });
        when(seats.findAvailable(anyString(), any(Instant.class))).thenAnswer(i ->
                allSeats.stream().filter(s -> s.getFlightNumber().equals(i.getArgument(0)) && free(s, i.getArgument(1))).toList());
        when(seats.findAvailableForFlights(anyCollection(), any(Instant.class))).thenAnswer(i -> {
            Collection<String> numbers = i.getArgument(0);
            return allSeats.stream().filter(s -> numbers.contains(s.getFlightNumber()) && free(s, i.getArgument(1))).toList();
        });
    }

    static boolean free(FlightSeat s, Instant now) {
        return !s.isClosed() && (s.isAvailable() || (s.getHoldExpiresAt() != null && s.getHoldExpiresAt().isBefore(now)));
    }

    void flight(String number, String departure, String status) {
        Instant dep = Instant.parse(departure);
        flights.add(new FlightSummary(number, "IST", "ADB", dep, dep.plus(Duration.ofHours(1)), "THY", status));
    }

    FlightSeat seat(String flight, String number, String cabin, String price) {
        FlightSeat s = new FlightSeat();
        s.setId(UUID.randomUUID());
        s.setFlightNumber(flight);
        s.setSeatNumber(number);
        s.setSeatType(cabin);
        s.setPrice(new BigDecimal(price));
        s.setAvailable(true);
        allSeats.add(s);
        return s;
    }

    void richFixture() {
        // today: one flight inside the sales cutoff (13:00 + 120 min), one already departed, one sellable
        flight("TK001", "2026-11-01T11:00:00Z", "SCHEDULED");
        seat("TK001", "1A", "ECONOMY", "50.00");
        flight("TK000", "2026-11-01T06:00:00Z", "SCHEDULED");
        seat("TK000", "1A", "ECONOMY", "10.00");
        flight("TK002", "2026-11-01T18:00:00Z", "SCHEDULED");
        seat("TK002", "1A", "ECONOMY", "300.00");
        seat("TK002", "2A", "BUSINESS", "900.00");
        // day 2: two flights, cabins, money rounding (HALF_EVEN)
        flight("TK010", "2026-11-02T07:00:00Z", "SCHEDULED");
        seat("TK010", "1A", "BUSINESS", "800.00");
        seat("TK010", "2A", "ECONOMY", "250.005");
        seat("TK010", "2B", "ECONOMY", "260.00");
        flight("TK011", "2026-11-02T15:00:00Z", "SCHEDULED");
        seat("TK011", "1A", "ECONOMY", "249.999");
        // day 3: sold out, cancelled, and one with a live hold (not free) plus an expired hold (free again)
        flight("TK020", "2026-11-03T08:00:00Z", "SCHEDULED");
        seat("TK020", "1A", "ECONOMY", "100.00").setAvailable(false);
        FlightSeat closed = seat("TK020", "1B", "ECONOMY", "90.00");
        closed.setClosed(true);
        closed.setAvailable(false);
        flight("TK021", "2026-11-03T09:00:00Z", "CANCELLED");
        seat("TK021", "1A", "ECONOMY", "20.00");
        flight("TK022", "2026-11-03T10:00:00Z", "SCHEDULED");
        FlightSeat live = seat("TK022", "1A", "ECONOMY", "120.00");
        live.setAvailable(false);
        live.setHoldExpiresAt(NOW.plusSeconds(600));
        FlightSeat expired = seat("TK022", "1B", "ECONOMY", "180.00");
        expired.setAvailable(false);
        expired.setHoldExpiresAt(NOW.minusSeconds(60));
        // 22:30Z on Nov 3 is 01:30 Nov 4 in Istanbul: belongs to day 4
        flight("TK030", "2026-11-03T22:30:00Z", "SCHEDULED");
        seat("TK030", "1A", "ECONOMY", "75.00");
        // flight without any seat row
        flight("TK031", "2026-11-04T12:00:00Z", "SCHEDULED");
        // day 5 and 6: nothing; day 7: one flight
        flight("TK060", "2026-11-07T12:00:00Z", "SCHEDULED");
        seat("TK060", "1A", "PREMIUM", "1250");
        // outside the window
        flight("TK099", "2026-11-08T12:00:00Z", "SCHEDULED");
        seat("TK099", "1A", "ECONOMY", "1.00");
    }

    @Test
    void everyDayMatchesSearchOffers() {
        richFixture();
        List<FareDay> days = calendar.calendar("IST", "ADB", TODAY, 7, 1);
        assertEquals(7, days.size());
        for (int i = 0; i < 7; i++) {
            FareDay day = days.get(i);
            assertEquals(TODAY.plusDays(i), day.date());
            List<FlightOffer> offers = supplier.searchOffers(new OfferSearch("IST", "ADB", day.date(), 1));
            BigDecimal expectedMin = offers.stream().map(FlightOffer::totalAmount).min(Comparator.naturalOrder()).orElse(null);
            long expectedFlights = offers.stream().map(FlightOffer::flightNumber).distinct().count();
            assertEquals(expectedMin, day.minPrice(), "minPrice on " + day.date());
            assertEquals(expectedFlights, day.flights(), "flights on " + day.date());
            assertEquals(expectedMin == null ? null : "TRY", day.currency());
        }
        // spot checks so the parity is not vacuous
        assertEquals(new BigDecimal("300.00"), days.get(0).minPrice());
        assertEquals(1, days.get(0).flights());
        assertEquals(new BigDecimal("250.00"), days.get(1).minPrice());
        assertEquals(2, days.get(1).flights());
        assertEquals(new BigDecimal("180.00"), days.get(2).minPrice());
        assertEquals(1, days.get(2).flights());
        assertEquals(new BigDecimal("75.00"), days.get(3).minPrice());
        assertEquals(new BigDecimal("1250.00"), days.get(6).minPrice());
    }

    @Test
    void daysWithoutOffersAreEmptyEntries() {
        List<FareDay> days = calendar.calendar("IST", "ADB", TODAY.plusDays(3), 3, 1);
        assertEquals(List.of(new FareDay(TODAY.plusDays(3), null, null, 0), new FareDay(TODAY.plusDays(4), null, null, 0),
                new FareDay(TODAY.plusDays(5), null, null, 0)), days);
        verify(seats, never()).findAvailableForFlights(anyCollection(), any(Instant.class));
    }

    @Test
    void unknownDepartureAirportGivesEmptyDays() {
        when(airportClient.getByIata("XXX")).thenThrow(mock(feign.FeignException.NotFound.class));
        List<FareDay> days = calendar.calendar("XXX", "ADB", TODAY, 2, 1);
        assertEquals(2, days.size());
        assertTrue(days.stream().allMatch(d -> d.minPrice() == null && d.flights() == 0));
    }

    @Test
    void oneFlightServiceCallAndOneSeatQueryForTheWholeWindow() {
        richFixture();
        calendar.calendar("IST", "ADB", TODAY, 7, 1);
        verify(flightClient, times(1)).searchWindow("IST", "ADB",
                TODAY.atStartOfDay(IST_ZONE).toInstant().toString(),
                TODAY.plusDays(7).atStartOfDay(IST_ZONE).toInstant().toString());
        verify(flightClient, never()).search(anyString(), anyString(), anyString());
        verify(seats, times(1)).findAvailableForFlights(anyCollection(), any(Instant.class));
        verify(seats, never()).findAvailable(anyString(), any(Instant.class));
    }

    @Test
    void invalidAirportIsRejected() {
        for (String code : List.of("IS", "ISTA", "1ST", "")) {
            BadRequestException e = assertThrows(BadRequestException.class, () -> calendar.calendar(code, "ADB", TODAY, 7, 1));
            assertEquals("INVALID_AIRPORT", e.getCode());
            e = assertThrows(BadRequestException.class, () -> calendar.calendar("IST", code, TODAY, 7, 1));
            assertEquals("INVALID_AIRPORT", e.getCode());
        }
        verifyNoInteractions(flightClient);
    }

    @Test
    void invalidDateRangeIsRejected() {
        for (int days : new int[]{0, 32, -1}) {
            BadRequestException e = assertThrows(BadRequestException.class, () -> calendar.calendar("IST", "ADB", TODAY, days, 1));
            assertEquals("INVALID_DATE_RANGE", e.getCode());
        }
        BadRequestException past = assertThrows(BadRequestException.class,
                () -> calendar.calendar("IST", "ADB", TODAY.minusDays(1), 7, 1));
        assertEquals("INVALID_DATE_RANGE", past.getCode());
        assertEquals(31, calendar.calendar("IST", "ADB", TODAY, 31, 1).size());
        assertEquals(1, calendar.calendar("IST", "ADB", TODAY, 1, 1).size());
    }

    @Test
    void todayIsTakenInIstanbulTime() {
        // 22:30Z on Oct 31 is already Nov 1 in Istanbul
        Clock lateUtc = Clock.fixed(Instant.parse("2026-10-31T22:30:00Z"), ZoneOffset.UTC);
        FareCalendarService late = new FareCalendarService(supplier, flightClient, airportClient, seats, lateUtc);
        assertThrows(BadRequestException.class, () -> late.calendar("IST", "ADB", LocalDate.parse("2026-10-31"), 7, 1));
        assertEquals(7, late.calendar("IST", "ADB", TODAY, 7, 1).size());
    }

    @Test
    void adultsOutsideOneToNineIsUnsupported() {
        for (int adults : new int[]{0, 10}) {
            BusinessRuleException e = assertThrows(BusinessRuleException.class, () -> calendar.calendar("IST", "ADB", TODAY, 7, adults));
            assertEquals("PASSENGER_COUNT_UNSUPPORTED", e.getRuleCode());
        }
    }

    @Test
    void everyDayMatchesSearchOffersForOneToThreeAdults() {
        richFixture();
        // group fixture: day 6 has a mixed-price cabin 150/150/175 and a 2-seat business cabin
        flight("TK050", "2026-11-06T12:00:00Z", "SCHEDULED");
        seat("TK050", "1A", "ECONOMY", "150.00");
        seat("TK050", "1B", "ECONOMY", "150.00");
        seat("TK050", "1C", "ECONOMY", "175.00");
        seat("TK050", "2A", "BUSINESS", "100.00");
        seat("TK050", "2B", "BUSINESS", "120.00");
        for (int adults = 1; adults <= 3; adults++) {
            List<FareDay> days = calendar.calendar("IST", "ADB", TODAY, 7, adults);
            for (FareDay day : days) {
                List<FlightOffer> offers = supplier.searchOffers(new OfferSearch("IST", "ADB", day.date(), adults));
                BigDecimal expectedMin = offers.stream().map(FlightOffer::totalAmount).min(Comparator.naturalOrder()).orElse(null);
                long expectedFlights = offers.stream().map(FlightOffer::flightNumber).distinct().count();
                assertEquals(expectedMin, day.minPrice(), "minPrice on " + day.date() + " adults " + adults);
                assertEquals(expectedFlights, day.flights(), "flights on " + day.date() + " adults " + adults);
            }
        }
        // spot checks so the parity is not vacuous
        assertEquals(new BigDecimal("100.00"), calendar.calendar("IST", "ADB", TODAY, 7, 1).get(5).minPrice());
        assertEquals(new BigDecimal("120.00"), calendar.calendar("IST", "ADB", TODAY, 7, 2).get(5).minPrice());
        assertEquals(new BigDecimal("175.00"), calendar.calendar("IST", "ADB", TODAY, 7, 3).get(5).minPrice());
        // day 2 (TK010 two economy seats, TK011 one seat): only TK010 is left for two adults
        FareDay day2 = calendar.calendar("IST", "ADB", TODAY, 7, 2).get(1);
        assertEquals(new BigDecimal("260.00"), day2.minPrice());
        assertEquals(1, day2.flights());
    }

    static feign.FeignException feign(int status) {
        feign.Request req = feign.Request.create(feign.Request.HttpMethod.GET, "http://flight-service/x",
                java.util.Map.of(), null, java.nio.charset.StandardCharsets.UTF_8, null);
        return feign.FeignException.errorStatus("FlightClient#searchWindow", feign.Response.builder().status(status)
                .reason("x").request(req).headers(java.util.Map.of()).build());
    }

    private String calendarCode(String from, String to) {
        return assertThrows(BadRequestException.class, () -> calendar.calendar(from, to, TODAY, 3, 1)).getCode();
    }

    @Test
    void malformedAirportsAreInvalidAirportWithoutCallingFlightService() {
        for (String bad : new String[]{"", "XX", "ISTA", "I'T"}) {
            assertEquals("INVALID_AIRPORT", calendarCode(bad, "ADB"));
        }
        verifyNoInteractions(airportClient);
        verify(flightClient, never()).searchWindow(anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void sameAirportIsRejectedBeforeAnyCall() {
        clearInvocations(airportClient);
        assertEquals("SAME_AIRPORT", calendarCode("IST", "IST"));
        assertEquals("SAME_AIRPORT", calendarCode(" ist ", "IST"));
        verifyNoInteractions(airportClient);
        verify(flightClient, never()).searchWindow(anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void lowerCaseCodesAreSearchedUpperCaseEvenInTurkishLocale() {
        java.util.Locale original = java.util.Locale.getDefault();
        try {
            java.util.Locale.setDefault(new java.util.Locale("tr", "TR"));
            calendar.calendar("ist", "adb", TODAY, 2, 1);
            verify(flightClient).searchWindow(eq("IST"), eq("ADB"), anyString(), anyString());
        } finally {
            java.util.Locale.setDefault(original);
        }
    }

    @Test
    void unknownArrivalAirportGivesEmptyDays() {
        when(flightClient.searchWindow(anyString(), eq("XXX"), anyString(), anyString())).thenThrow(feign(404));
        List<FareDay> days = calendar.calendar("IST", "XXX", TODAY, 2, 1);
        assertEquals(2, days.size());
        assertTrue(days.stream().allMatch(d -> d.minPrice() == null && d.flights() == 0));
    }

    @Test
    void otherClientErrorOnWindowSearchIsInvalidFlightSearch() {
        when(flightClient.searchWindow(anyString(), eq("ADB"), anyString(), anyString())).thenThrow(feign(400));
        assertEquals("INVALID_FLIGHT_SEARCH", calendarCode("IST", "ADB"));
    }

    @Test
    void windowSearchOutagesStayServiceUnavailable() {
        for (int status : new int[]{503, 500}) {
            doThrow(feign(status)).when(flightClient).searchWindow(anyString(), eq("ADB"), anyString(), anyString());
            assertThrows(com.waylo.flightseatinventoryservice.exception.ServiceUnavailableException.class,
                    () -> calendar.calendar("IST", "ADB", TODAY, 2, 1));
        }
    }
}
