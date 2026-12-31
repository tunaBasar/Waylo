package com.waylo.hotelservice.amenity;

import com.waylo.hotelservice.controller.HotelController;
import com.waylo.hotelservice.security.HotelAccessGuard;
import com.waylo.hotelservice.service.HotelSearchService;
import com.waylo.hotelservice.service.HotelService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AmenityControllerTest {

    private final AmenityService amenityService = mock(AmenityService.class);
    private final HotelAccessGuard guard = mock(HotelAccessGuard.class);
    private final HotelService hotelService = mock(HotelService.class);
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        HotelController hotels = new HotelController(hotelService, guard, mock(HotelSearchService.class),
                mock(com.waylo.hotelservice.service.ReviewService.class),
                mock(com.waylo.hotelservice.publication.HotelPublicationService.class),
                mock(com.waylo.hotelservice.media.HotelMediaService.class), amenityService);
        mvc = MockMvcBuilders.standaloneSetup(hotels, new AmenityController(amenityService, guard))
                .setControllerAdvice(new AmenityExceptionHandler()).build();
    }

    @Test
    void unknownAmenityInSearchIs400InvalidAmenity() throws Exception {
        when(amenityService.match(List.of("free_wifi", "bogus")))
                .thenThrow(new AmenityValidationException("INVALID_AMENITY", "unknown amenity: bogus"));
        mvc.perform(get("/api/hotels/search").param("city", "Antalya").param("amenities", "free_wifi,bogus"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_AMENITY"));
        verify(hotelService, never()).search(any(), any(), any());
    }

    @Test
    void undatedSearchWithAmenitiesAsksOnlyTheMatchingHotels() throws Exception {
        UUID id = UUID.randomUUID();
        AmenityMatch match = new AmenityMatch(java.util.Set.of(id), null);
        when(amenityService.match(List.of("spa"))).thenReturn(match);
        when(hotelService.searchAmong(match.hotelIds(), "Antalya", null, null)).thenReturn(List.of());
        mvc.perform(get("/api/hotels/search").param("city", "Antalya").param("amenities", "spa"))
                .andExpect(status().isOk());
        verify(hotelService).searchAmong(match.hotelIds(), "Antalya", null, null);
        verify(hotelService, never()).search(any(), any(), any());
    }

    @Test
    void catalogueIsPublic_readNeedsReadable_writeNeedsHotelManage() throws Exception {
        UUID hotel = UUID.randomUUID();
        UUID user = UUID.randomUUID();
        when(amenityService.catalogue()).thenReturn(List.of(
                new AmenityDtos.CatalogueItem("spa", "POOL_WELLNESS", "HOTEL", "Spa", "Spa")));
        mvc.perform(get("/api/hotels/amenity-catalogue"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].code").value("spa"));

        mvc.perform(get("/api/hotels/" + hotel + "/amenities")).andExpect(status().isOk());
        verify(guard).requireReadable(null, null, hotel);

        doThrow(new com.waylo.hotelservice.exception.AccessDeniedException("no"))
                .when(guard).requireHotelManage(user, hotel);
        try {
            mvc.perform(put("/api/hotels/" + hotel + "/amenities").header("X-User-Id", user)
                    .contentType(MediaType.APPLICATION_JSON).content("{\"hotelCodes\":[\"spa\"]}"));
        } catch (Exception expected) {
            // no global handler in this standalone setup: the guard exception surfaces
        }
        verify(amenityService, never()).update(eq(hotel), any());
    }
}
