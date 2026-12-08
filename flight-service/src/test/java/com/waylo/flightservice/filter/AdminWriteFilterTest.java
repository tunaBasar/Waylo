package com.waylo.flightservice.filter;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.ServletException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThat;

class AdminWriteFilterTest {

    private AdminWriteFilter filter;
    private ObjectMapper objectMapper;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        filter = new AdminWriteFilter(objectMapper);
    }

    // --- Anon write requests (no X-User-Id) -> 401 ---

    @Test
    void anonPostToFlights_returns401() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/flights");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(401);
        assertThat(chain.getRequest()).isNull();
        String body = response.getContentAsString();
        assertThat(body).contains("\"error\":\"UNAUTHORIZED\"");
        assertThat(body).contains("\"status\":401");
    }

    @Test
    void blankUserIdPostToFlights_returns401() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/flights");
        request.addHeader("X-User-Id", "   ");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(401);
        assertThat(chain.getRequest()).isNull();
    }

    @Test
    void missingUserIdPostToFlights_returns401() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/flights");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(401);
        assertThat(chain.getRequest()).isNull();
    }

    // --- Non-admin role on write paths -> 403 ---

    @Test
    void userRolePutToAirports_returns403() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("PUT", "/api/airports/x");
        request.addHeader("X-User-Id", "user-1");
        request.addHeader("X-User-Role", "USER");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(403);
        assertThat(chain.getRequest()).isNull();
        String body = response.getContentAsString();
        assertThat(body).contains("\"error\":\"FORBIDDEN\"");
    }

    @Test
    void userRolePostToFlightsCancel_returns403() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/flights/x/cancel");
        request.addHeader("X-User-Id", "user-1");
        request.addHeader("X-User-Role", "USER");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(403);
        assertThat(chain.getRequest()).isNull();
    }

    @Test
    void adminLowercaseRole_returns403() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/flights/x");
        request.addHeader("X-User-Id", "admin-1");
        request.addHeader("X-User-Role", "admin");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(403);
        assertThat(chain.getRequest()).isNull();
    }

    // --- ADMIN role passes ---

    @Test
    void adminDeleteToFlightsPasses() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("DELETE", "/api/flights/x");
        request.addHeader("X-User-Id", "admin-1");
        request.addHeader("X-User-Role", "ADMIN");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(chain.getRequest()).isNotNull();
    }

    // --- Safe methods pass without headers ---

    @Test
    void getToFlightsWithoutHeadersPasses() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/flights");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(chain.getRequest()).isNotNull();
    }

    // --- Non-protected paths pass without headers ---

    @Test
    void postToHotelsWithoutHeadersPasses() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/hotels");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(chain.getRequest()).isNotNull();
    }

    @Test
    void postToFlightsXWithoutHeadersPasses() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/flightsX");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(chain.getRequest()).isNotNull();
    }

    // --- /api/flights/schedules: admin-only for reads too ---

    private MockHttpServletResponse get(String path, String userId, String role) throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", path);
        if (userId != null) request.addHeader("X-User-Id", userId);
        if (role != null) request.addHeader("X-User-Role", role);
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        if (response.getStatus() == 200) assertThat(chain.getRequest()).isNotNull();
        else assertThat(chain.getRequest()).isNull();
        return response;
    }

    @Test
    void anonymousGetSchedules_returns401() throws ServletException, IOException {
        MockHttpServletResponse r = get("/api/flights/schedules", null, null);
        assertThat(r.getStatus()).isEqualTo(401);
        assertThat(r.getContentAsString()).contains("\"error\":\"UNAUTHORIZED\"");
    }

    @Test
    void userGetScheduleDetail_returns403() throws ServletException, IOException {
        MockHttpServletResponse r = get("/api/flights/schedules/abc/cabins", "user-1", "USER");
        assertThat(r.getStatus()).isEqualTo(403);
        assertThat(r.getContentAsString()).contains("\"error\":\"FORBIDDEN\"");
    }

    @Test
    void adminGetSchedulesPasses() throws ServletException, IOException {
        assertThat(get("/api/flights/schedules", "admin-1", "ADMIN").getStatus()).isEqualTo(200);
    }

    @Test
    void optionsSchedulesPassesForPreflight() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("OPTIONS", "/api/flights/schedules");
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, new MockHttpServletResponse(), chain);
        assertThat(chain.getRequest()).isNotNull();
    }

    @Test
    void publicFlightReadsStayOpen() throws ServletException, IOException {
        assertThat(get("/api/flights/search", null, null).getStatus()).isEqualTo(200);
        assertThat(get("/api/flights/3f1c2a4e-0000-0000-0000-000000000001", null, null).getStatus()).isEqualTo(200);
        assertThat(get("/api/flights/schedulesX", null, null).getStatus()).isEqualTo(200);
        assertThat(get("/api/airports", null, null).getStatus()).isEqualTo(200);
    }
}
