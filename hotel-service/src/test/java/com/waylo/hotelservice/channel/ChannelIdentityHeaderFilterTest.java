package com.waylo.hotelservice.channel;

import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.concurrent.atomic.AtomicBoolean;

import static org.assertj.core.api.Assertions.assertThat;

/** D123 4.4: a request with a key cannot pass identity headers such as X-User-Id or X-User-Role. */
class ChannelIdentityHeaderFilterTest {

    private final ChannelIdentityHeaderFilter filter = new ChannelIdentityHeaderFilter();

    private MockHttpServletResponse run(MockHttpServletRequest req, AtomicBoolean reached) throws Exception {
        MockHttpServletResponse res = new MockHttpServletResponse();
        FilterChain chain = (rq, rs) -> reached.set(true);
        filter.doFilter(req, res, chain);
        return res;
    }

    @Test
    void everyIdentityHeaderIsRefusedOnChannelPaths() throws Exception {
        for (String h : ChannelIdentityHeaderFilter.FORBIDDEN) {
            MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/channel/v1/hotels");
            req.addHeader("X-Api-Key", "wlc_0123456789abcdef_" + "A".repeat(43));
            req.addHeader(h, "ADMIN");
            AtomicBoolean reached = new AtomicBoolean();
            MockHttpServletResponse res = run(req, reached);
            assertThat(res.getStatus()).as(h).isEqualTo(400);
            assertThat(res.getContentAsString()).contains("IDENTITY_HEADER_NOT_ALLOWED").doesNotContain("AAAA");
            assertThat(reached).as(h).isFalse();
        }
    }

    @Test
    void keyOnlyRequestPassesAndOtherPathsAreNotTouched() throws Exception {
        MockHttpServletRequest ok = new MockHttpServletRequest("GET", "/api/channel/v1/hotels");
        ok.addHeader("X-Api-Key", "x");
        AtomicBoolean reached = new AtomicBoolean();
        run(ok, reached);
        assertThat(reached).isTrue();

        MockHttpServletRequest partner = new MockHttpServletRequest("GET", "/api/hotels/1/inventory");
        partner.addHeader("X-User-Id", "u");
        AtomicBoolean reached2 = new AtomicBoolean();
        run(partner, reached2);
        assertThat(reached2).isTrue();
    }
}
