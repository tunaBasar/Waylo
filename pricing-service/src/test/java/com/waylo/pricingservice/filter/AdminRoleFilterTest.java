package com.waylo.pricingservice.filter;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Every /api/admin request except OPTIONS needs X-User-Role = ADMIN, reads included; other paths are untouched. */
class AdminRoleFilterTest {

    private final AdminRoleFilter filter = new AdminRoleFilter(new ObjectMapper());

    private record Result(MockHttpServletResponse response, MockFilterChain chain) {
        boolean passed() {
            return chain.getRequest() != null;
        }
    }

    private Result call(String method, String path, String role) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest(method, path);
        if (role != null) {
            request.addHeader("X-User-Role", role);
        }
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        return new Result(response, chain);
    }

    @Test
    void customerCannotReadAdminEndpoints() throws Exception {
        for (String path : List.of("/api/admin/campaigns", "/api/admin/campaigns/7/promo-codes", "/api/admin/tax-rates")) {
            Result r = call("GET", path, "USER");
            assertThat(r.passed()).as(path).isFalse();
            assertThat(r.response().getStatus()).as(path).isEqualTo(403);
            assertThat(r.response().getContentAsString()).contains("Admin role required").contains("FORBIDDEN");
        }
    }

    @Test
    void missingRoleCannotReadAndHeadIsAdminOnlyToo() throws Exception {
        assertThat(call("GET", "/api/admin/campaigns", null).response().getStatus()).isEqualTo(403);
        assertThat(call("HEAD", "/api/admin/tax-rates", "USER").response().getStatus()).isEqualTo(403);
    }

    @Test
    void adminCanReadAndWrite() throws Exception {
        for (String method : List.of("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE")) {
            Result r = call(method, "/api/admin/campaigns", "ADMIN");
            assertThat(r.passed()).as(method).isTrue();
            assertThat(r.response().getStatus()).as(method).isEqualTo(200);
        }
    }

    @Test
    void writesStayForbiddenForCustomers() throws Exception {
        for (String method : List.of("POST", "PUT", "PATCH", "DELETE")) {
            assertThat(call(method, "/api/admin/campaigns", "USER").response().getStatus()).as(method).isEqualTo(403);
        }
    }

    @Test
    void optionsPreflightPasses() throws Exception {
        Result r = call("OPTIONS", "/api/admin/campaigns", null);
        assertThat(r.passed()).isTrue();
        assertThat(r.response().getStatus()).isEqualTo(200);
    }

    @Test
    void otherPathsAreNotAffected() throws Exception {
        assertThat(call("GET", "/api/open-tickets/me", "USER").passed()).isTrue();
        assertThat(call("POST", "/api/pricing/preview", null).passed()).isTrue();
        assertThat(call("GET", "/api/pricing/preview", null).passed()).isTrue();
    }
}
