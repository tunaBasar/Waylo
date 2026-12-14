package com.waylo.crmservice.controller;

import com.waylo.crmservice.dto.TravellerDtos.TravellerRequest;
import com.waylo.crmservice.dto.TravellerDtos.TravellerResponse;
import com.waylo.crmservice.exception.GlobalExceptionHandler;
import com.waylo.crmservice.exception.TravellerException;
import com.waylo.crmservice.filter.CrmAccessFilter;
import com.waylo.crmservice.service.TravellerService;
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

class TravellerControllerTest {

    private final TravellerService service = mock(TravellerService.class);
    private final TravellerController controller = new TravellerController(service);
    private final UUID me = UUID.randomUUID();
    private final UUID id = UUID.randomUUID();
    private final TravellerRequest req = new TravellerRequest("Ayşe", "Yılmaz", "FEMALE", LocalDate.of(1990, 5, 1), "TR",
            "TCKN", "10000000146", null, null);
    private final TravellerResponse res = new TravellerResponse(id, "Ayşe", "Yılmaz", "FEMALE", LocalDate.of(1990, 5, 1), "TR",
            "TCKN", "10000000146", "*******0146", null, null, null, Instant.now(), Instant.now());

    @Test
    void crudUsesTheCallersIdAndContractStatuses() {
        when(service.list(me)).thenReturn(List.of(res));
        when(service.create(me, req)).thenReturn(res);
        when(service.update(me, id, req)).thenReturn(res);
        assertThat(controller.list(me).getBody().data()).containsExactly(res);
        var created = controller.create(me, req);
        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(created.getBody().data()).isEqualTo(res);
        assertThat(controller.update(me, id, req).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(controller.delete(me, id).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(controller.used(me, id).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(service).delete(me, id);
        verify(service).markUsed(me, id);
    }

    @Test
    void errorBodyCarriesCodeAndField() {
        var handler = new GlobalExceptionHandler();
        var http = new MockHttpServletRequest("POST", "/api/customers/me/travellers");
        var invalid = handler.handleTraveller(TravellerException.invalid("identityNumber", "T.C. kimlik numarası geçersiz."), http);
        assertThat(invalid.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(invalid.getBody()).containsEntry("error", "TRAVELLER_INVALID").containsEntry("field", "identityNumber");
        var limit = handler.handleTraveller(new TravellerException(HttpStatus.CONFLICT, "TRAVELLER_LIMIT", null,
                "En fazla 20 yolcu kaydedebilirsiniz."), http);
        assertThat(limit.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(limit.getBody()).containsEntry("error", "TRAVELLER_LIMIT");
    }

    private int filter(String method, String uri, String userId, String role) throws Exception {
        MockHttpServletRequest r = new MockHttpServletRequest(method, uri);
        r.setRequestURI(uri);
        if (userId != null) r.addHeader("X-User-Id", userId);
        if (role != null) r.addHeader("X-User-Role", role);
        MockHttpServletResponse out = new MockHttpServletResponse();
        FilterChain chain = mock(FilterChain.class);
        new CrmAccessFilter().doFilter(r, out, chain);
        try {
            verify(chain).doFilter(any(), any());
            return 200;
        } catch (AssertionError e) {
            return out.getStatus();
        }
    }

    @Test
    void accessFilter_authenticatedCustomersOnly() throws Exception {
        assertThat(filter("GET", "/api/customers/me/travellers", null, null)).isEqualTo(401);
        assertThat(filter("GET", "/api/customers/me/travellers", "u", "USER")).isEqualTo(200);
        assertThat(filter("POST", "/api/customers/me/travellers", "u", "USER")).isEqualTo(200);
        assertThat(filter("PUT", "/api/customers/me/travellers/" + id, "u", "USER")).isEqualTo(200);
        assertThat(filter("DELETE", "/api/customers/me/travellers/" + id, "u", "USER")).isEqualTo(200);
        assertThat(filter("POST", "/api/customers/me/travellers/" + id + "/used", "u", "USER")).isEqualTo(200);
        assertThat(filter("GET", "/api/customers/me/travellersX", "u", "USER")).isEqualTo(403);
    }
}
