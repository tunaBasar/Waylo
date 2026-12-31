package com.waylo.hotelservice.channel;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * A channel request is identified by its API key only. It must not carry identity headers: the gateway strips them,
 * and this filter refuses any that still arrive (direct calls), before the tenant filter could read X-User-Role.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class ChannelIdentityHeaderFilter extends OncePerRequestFilter {

    static final List<String> FORBIDDEN = List.of("X-User-Id", "X-User-Email", "X-User-Role", "X-Internal-Token", "X-Service-Token");

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String uri = request.getRequestURI();
        return !(uri.equals("/api/channel") || uri.startsWith("/api/channel/"));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        for (String h : FORBIDDEN) {
            if (request.getHeader(h) != null) {
                response.setStatus(HttpServletResponse.SC_BAD_REQUEST);
                response.setContentType("application/json");
                response.getOutputStream().write(("{\"error\":{\"code\":\"IDENTITY_HEADER_NOT_ALLOWED\",\"message\":\""
                        + "Channel requests are authenticated by X-Api-Key only, remove the " + h + " header\"}}")
                        .getBytes(StandardCharsets.UTF_8));
                return;
            }
        }
        chain.doFilter(request, response);
    }
}
