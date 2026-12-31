package com.waylo.hotelservice.controller;

import com.waylo.hotelservice.dto.CitySuggestion;
import com.waylo.hotelservice.security.HotelAccessGuard;
import com.waylo.hotelservice.service.HotelCityService;
import com.waylo.hotelservice.service.HotelSearchService;
import com.waylo.hotelservice.service.HotelService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class HotelCityControllerTest {

    private final HotelCityService cityService = mock(HotelCityService.class);
    private final HotelService hotelService = mock(HotelService.class);
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        HotelController hotelController = new HotelController(hotelService, mock(HotelAccessGuard.class),
                mock(HotelSearchService.class), mock(com.waylo.hotelservice.service.ReviewService.class),
                mock(com.waylo.hotelservice.publication.HotelPublicationService.class),
                mock(com.waylo.hotelservice.media.HotelMediaService.class),
                mock(com.waylo.hotelservice.amenity.AmenityService.class));
        mvc = MockMvcBuilders.standaloneSetup(hotelController, new HotelCityController(cityService)).build();
    }

    @Test
    void literalCitiesPathIsNotCapturedByIdRoute() throws Exception {
        when(cityService.suggest("an", 5)).thenReturn(List.of(new CitySuggestion("Ankara", "Türkiye", 3)));
        mvc.perform(get("/api/hotels/cities").param("q", "an").param("limit", "5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data[0].city").value("Ankara"))
                .andExpect(jsonPath("$.data[0].hotelCount").value(3));
        verifyNoInteractions(hotelService);
    }

    @Test
    void paramsAreOptional() throws Exception {
        when(cityService.suggest(any(), any())).thenReturn(List.of());
        mvc.perform(get("/api/hotels/cities")).andExpect(status().isOk());
        verify(cityService).suggest(null, null);
    }

    @Test
    void tooLongQueryIs400() throws Exception {
        mvc.perform(get("/api/hotels/cities").param("q", "a".repeat(51)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_QUERY"));
        verifyNoInteractions(cityService);
    }
}
