package com.waylo.hotelservice.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class HotelAreaControllerTest {

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.standaloneSetup(new HotelAreaController()).build();
    }

    @Test
    void provinceMapsToTurkishSpelling() throws Exception {
        mvc.perform(get("/api/hotels/area").param("city", " istanbul "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.city").value("istanbul"))
                .andExpect(jsonPath("$.data.province").value("İstanbul"));
    }

    @Test
    void townMapsToItsProvince() throws Exception {
        mvc.perform(get("/api/hotels/area").param("city", "Göreme"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.province").value("Nevşehir"));
        mvc.perform(get("/api/hotels/area").param("city", "Bodrum"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.province").value("Muğla"));
    }

    @Test
    void unknownHasNullProvince() throws Exception {
        mvc.perform(get("/api/hotels/area").param("city", "Atlantis"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.city").value("Atlantis"))
                .andExpect(jsonPath("$.data.province").value(org.hamcrest.Matchers.nullValue()));
    }

    @Test
    void townWithNearestAirportsListsThemInOrder() throws Exception {
        mvc.perform(get("/api/hotels/area").param("city", "Kuşadası"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.airports.length()").value(2))
                .andExpect(jsonPath("$.data.airports[0]").value("ADB"))
                .andExpect(jsonPath("$.data.airports[1]").value("BJV"));
    }

    @Test
    void townWithoutListAndUnknownHaveEmptyAirports() throws Exception {
        mvc.perform(get("/api/hotels/area").param("city", "Bodrum"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.airports.length()").value(0));
        mvc.perform(get("/api/hotels/area").param("city", "Atlantis"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.airports.length()").value(0));
    }

    @Test
    void blankIsRejected() throws Exception {
        mvc.perform(get("/api/hotels/area").param("city", "   "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("CITY_REQUIRED"));
        mvc.perform(get("/api/hotels/area"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("CITY_REQUIRED"));
    }

    @Test
    void tooLongIsRejected() throws Exception {
        mvc.perform(get("/api/hotels/area").param("city", "a".repeat(51)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_QUERY"));
    }
}
