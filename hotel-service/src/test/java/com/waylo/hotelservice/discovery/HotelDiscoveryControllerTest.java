package com.waylo.hotelservice.discovery;

import com.waylo.hotelservice.discovery.DiscoveryDtos.CalendarDay;
import com.waylo.hotelservice.discovery.DiscoveryDtos.DiscoveryPage;
import com.waylo.hotelservice.discovery.DiscoveryDtos.HotelDiscoveryItem;
import com.waylo.hotelservice.discovery.DiscoveryDtos.Money;
import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.dto.ErrorResponse;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class HotelDiscoveryControllerTest {

    private final HotelDiscoveryService service = mock(HotelDiscoveryService.class);
    private final HotelDiscoveryController controller = new HotelDiscoveryController(service,
            mock(com.waylo.hotelservice.amenity.AmenityService.class));

    @Test
    void discoverPassesParamsAndSetsTotalHeader() {
        LocalDate from = LocalDate.of(2026, 7, 1);
        HotelDiscoveryItem item = new HotelDiscoveryItem(UUID.randomUUID(), UUID.randomUUID(), "H", "İzmir", "TR",
                "a", 4, "d", null, null, true, 1, null, null, null, 0, "PUBLISHED", 1, null,
                new Money(new BigDecimal("100.00"), "TRY"), from, 3);
        when(service.discover("izmir", 3, from, 10, 2, 5, "stars", 4, "250.50", List.of(8, 1), 2))
                .thenReturn(new DiscoveryPage(List.of(item), 17));

        ResponseEntity<ApiResponse<List<HotelDiscoveryItem>>> res =
                controller.discover("izmir", 3, from, 10, 2, 5, "stars", 4, "250.50", List.of(8, 1), 2, null);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getHeaders().getFirst("X-Total-Count")).isEqualTo("17");
        assertThat(res.getBody().success()).isTrue();
        assertThat(res.getBody().data()).containsExactly(item);
    }

    @Test
    void discoverLeavesDefaultsToTheServiceWhenParamsAreOmitted() {
        when(service.discover("x", null, null, null, null, null, null, null, null, null, null))
                .thenReturn(new DiscoveryPage(List.of(), 0));
        ResponseEntity<ApiResponse<List<HotelDiscoveryItem>>> res =
                controller.discover("x", null, null, null, null, null, null, null, null, null, null, null);
        assertThat(res.getHeaders().getFirst("X-Total-Count")).isEqualTo("0");
        assertThat(res.getBody().data()).isEmpty();
        verify(service).discover("x", null, null, null, null, null, null, null, null, null, null);
    }

    @Test
    void calendarWrapsDaysInApiResponse() {
        UUID id = UUID.randomUUID();
        LocalDate from = LocalDate.of(2026, 7, 1);
        List<CalendarDay> days = List.of(new CalendarDay(from, true, new Money(BigDecimal.TEN, "EUR")),
                new CalendarDay(from.plusDays(1), false, null));
        when(service.calendar(id, from, 2, 2, 1, List.of(5))).thenReturn(days);

        ResponseEntity<ApiResponse<List<CalendarDay>>> res = controller.calendar(id, from, 2, 2, 1, List.of(5));

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody().data()).isEqualTo(days);
    }

    @Test
    void validationErrorsMapTo400WithTheirCode() {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/hotels/discover");
        ResponseEntity<ErrorResponse> res = new DiscoveryExceptionHandler()
                .handle(new DiscoveryValidationException("CITY_REQUIRED", "city is required"), req);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(res.getBody().error()).isEqualTo("CITY_REQUIRED");
        assertThat(res.getBody().path()).isEqualTo("/api/hotels/discover");
    }

}
