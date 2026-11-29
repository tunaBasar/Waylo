package com.waylo.flightservice.controller;

import com.waylo.flightservice.dto.AirportResponse;
import com.waylo.flightservice.exception.GlobalExceptionHandler;
import com.waylo.flightservice.exception.InvalidQueryException;
import com.waylo.flightservice.service.AirportService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AirportSearchControllerTest {

    private final AirportService service = mock(AirportService.class);
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.standaloneSetup(new AirportController(service))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @Test
    void searchReturnsEnvelopeAndIsNotCapturedByIdRoute() throws Exception {
        AirportResponse esb = new AirportResponse(null, "ESB", "Ankara Esenboğa Havalimanı", "Ankara", "Türkiye",
                "Europe/Istanbul", null, null, null, null);
        when(service.search(eq("an"), eq(5))).thenReturn(List.of(esb));
        mvc.perform(get("/api/airports/search").param("q", "an").param("limit", "5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data[0].iataCode").value("ESB"));
    }

    @Test
    void limitIsOptional() throws Exception {
        when(service.search(any(), any())).thenReturn(List.of());
        mvc.perform(get("/api/airports/search").param("q", "an")).andExpect(status().isOk());
        verify(service).search("an", null);
    }

    @Test
    void invalidQueryIs400() throws Exception {
        when(service.search(any(), any())).thenThrow(new InvalidQueryException("bad"));
        mvc.perform(get("/api/airports/search"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_QUERY"));
    }
}
