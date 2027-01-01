package com.waylo.crmservice.controller;

import com.waylo.crmservice.dto.PriceAlertDtos.CreateResult;
import com.waylo.crmservice.dto.PriceAlertDtos.PriceAlertRequest;
import com.waylo.crmservice.dto.PriceAlertDtos.PriceAlertResponse;
import com.waylo.crmservice.filter.CrmAccessFilter;
import com.waylo.crmservice.service.PriceAlertService;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class PriceAlertControllerTest {

    private final PriceAlertService service = mock(PriceAlertService.class);
    private final PriceAlertController controller = new PriceAlertController(service);
    private final UUID me = UUID.randomUUID();
    private final PriceAlertRequest req = new PriceAlertRequest("FLIGHT", "IST", "AYT", "2026-12-12", 1);
    private final PriceAlertResponse alert = new PriceAlertResponse(UUID.randomUUID(), "FLIGHT", "IST", "AYT",
            LocalDate.of(2026, 12, 12), 1, null, null, null, null, "ACTIVE", null, Instant.now(), null, null, null, java.util.List.of(), null);

    @Test
    void create_new_201() {
        when(service.create(me, req)).thenReturn(new CreateResult(alert, true));
        var res = controller.create(me, req);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(res.getBody().data()).isEqualTo(alert);
    }

    @Test
    void create_existing_200SameAlert() {
        when(service.create(me, req)).thenReturn(new CreateResult(alert, false));
        var res = controller.create(me, req);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody().data().id()).isEqualTo(alert.id());
    }

    @Test
    void list_usesCallerIdOnly() {
        when(service.list(me)).thenReturn(List.of(alert));
        assertThat(controller.list(me).getBody().data()).containsExactly(alert);
    }

    @Test
    void delete_204() {
        assertThat(controller.delete(me, alert.id()).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(service).delete(me, alert.id());
    }

    private int filter(String userId, String role) throws Exception {
        MockHttpServletRequest r = new MockHttpServletRequest("POST", "/api/price-alerts");
        r.setRequestURI("/api/price-alerts");
        if (userId != null) r.addHeader("X-User-Id", userId);
        if (role != null) r.addHeader("X-User-Role", role);
        MockHttpServletResponse res = new MockHttpServletResponse();
        FilterChain chain = mock(FilterChain.class);
        new CrmAccessFilter().doFilter(r, res, chain);
        try { verify(chain).doFilter(any(), any()); return 200; } catch (AssertionError e) { return res.getStatus(); }
    }

    @Test void filter_anonymous_401() throws Exception { assertThat(filter(null, null)).isEqualTo(401); }
    @Test void filter_customer_allowed() throws Exception { assertThat(filter(me.toString(), "USER")).isEqualTo(200); }
    @Test void filter_admin_403() throws Exception { assertThat(filter(me.toString(), "ADMIN")).isEqualTo(403); }
}
