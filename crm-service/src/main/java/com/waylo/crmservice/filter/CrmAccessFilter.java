package com.waylo.crmservice.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import com.waylo.serviceauth.ServiceAuthFilter;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * Edge access rules for customer PII (the gateway verifies the JWT and sets X-User-Id / X-User-Role).
 * ADMIN: everything. Any other authenticated user: only GET /api/customers/me. Service-to-service
 * (notification-service e-mail lookup): GET with a verified X-Service-Token (service-auth-common). Everything else: 401/403.
 * /api/friends/** and /api/favourites/**: any authenticated customer (X-User-Id). /internal/**: services only (verified X-Service-Token).
 * /api/price-alerts/**: customers only (role USER): anonymous 401, other roles 403.
 */
@Component
public class CrmAccessFilter extends OncePerRequestFilter {

    @Override
    public boolean shouldNotFilter(HttpServletRequest request) {
        String p = request.getRequestURI();
        return !(p.startsWith("/api/customers") || p.startsWith("/api/loyalty") || isDltPath(p) || isFriendsPath(p) || isFavouritesPath(p) || isPriceAlertsPath(p) || isInternalPath(p));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (isInternalPath(request.getRequestURI())) {
            // Split-bill lookups: only services (verified X-Service-Token), never customers or admins.
            if (ServiceAuthFilter.isServiceCall(request)) {
                chain.doFilter(request, response);
            } else {
                deny(response, 401, "Unauthorized internal request");
            }
            return;
        }
        if (isFriendsPath(request.getRequestURI()) || isFavouritesPath(request.getRequestURI())) {
            // Any authenticated customer, own data only (the controller always uses the caller's X-User-Id).
            String uid = request.getHeader("X-User-Id");
            if (uid == null || uid.isBlank()) {
                deny(response, 401, "Authentication required");
            } else {
                chain.doFilter(request, response);
            }
            return;
        }
        if (isPriceAlertsPath(request.getRequestURI())) {
            String uid = request.getHeader("X-User-Id");
            if (uid == null || uid.isBlank()) {
                deny(response, 401, "Authentication required");
            } else if ("USER".equals(request.getHeader("X-User-Role"))) {
                chain.doFilter(request, response);
            } else {
                deny(response, 403, "Customer role required");
            }
            return;
        }
        if (isDltPath(request.getRequestURI())) {
            // Kafka DLT admin: ADMIN only, no service-token bypass.
            String uid = request.getHeader("X-User-Id");
            if (uid == null || uid.isBlank()) {
                deny(response, 401, "Authentication required");
            } else if ("ADMIN".equals(request.getHeader("X-User-Role"))) {
                chain.doFilter(request, response);
            } else {
                deny(response, 403, "Admin role required");
            }
            return;
        }
        // Caller verified (signature, audience, allowlist) by service-auth-common's ServiceAuthFilter.
        if (ServiceAuthFilter.isServiceCall(request) && "GET".equals(request.getMethod())) {
            chain.doFilter(request, response);
            return;
        }
        String userId = request.getHeader("X-User-Id");
        if (userId == null || userId.isBlank()) {
            deny(response, 401, "Authentication required");
            return;
        }
        if ("ADMIN".equals(request.getHeader("X-User-Role"))) {
            chain.doFilter(request, response);
            return;
        }
        if ("GET".equals(request.getMethod()) && "/api/customers/me".equals(request.getRequestURI())) {
            chain.doFilter(request, response);
            return;
        }
        // IYZICO-CONTRACT.md 3.1: own billing data (the controller uses the caller's X-User-Id)
        // V16: own contact preference (the controller uses the caller's X-User-Id)
        if ("/api/customers/me/contact-preference".equals(request.getRequestURI())
                && ("GET".equals(request.getMethod()) || "PUT".equals(request.getMethod()))) {
            chain.doFilter(request, response);
            return;
        }
        if ("PUT".equals(request.getMethod()) && "/api/customers/me/billing".equals(request.getRequestURI())) {
            chain.doFilter(request, response);
            return;
        }
        // SAVED-TRAVELLERS-CONTRACT.md 2: own saved travellers (the controller scopes every call to the caller's X-User-Id)
        if (isTravellersPath(request.getRequestURI())) {
            chain.doFilter(request, response);
            return;
        }
        // LOYALTY-CONTRACT.md 5: own balance, history and checkout quote (the controller uses the caller's X-User-Id)
        if ("GET".equals(request.getMethod()) && ("/api/customers/me/loyalty".equals(request.getRequestURI())
                || "/api/customers/me/loyalty/quote".equals(request.getRequestURI())
                || request.getRequestURI().startsWith("/api/customers/me/loyalty/orders/"))) {
            chain.doFilter(request, response);
            return;
        }
        deny(response, 403, "Admin role required");
    }

    private static boolean isTravellersPath(String p) {
        return p.equals("/api/customers/me/travellers") || p.startsWith("/api/customers/me/travellers/");
    }

    private static boolean isFriendsPath(String p) {
        return p.equals("/api/friends") || p.startsWith("/api/friends/");
    }

    private static boolean isFavouritesPath(String p) {
        return p.equals("/api/favourites") || p.startsWith("/api/favourites/");
    }

    private static boolean isPriceAlertsPath(String p) {
        return p.equals("/api/price-alerts") || p.startsWith("/api/price-alerts/");
    }

    private static boolean isInternalPath(String p) {
        return p.equals("/internal") || p.startsWith("/internal/");
    }

    private static boolean isDltPath(String p) {
        return p.equals("/api/admin/kafka-dlt") || p.startsWith("/api/admin/kafka-dlt/");
    }

    private void deny(HttpServletResponse response, int status, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        response.getWriter().write("{\"success\":false,\"data\":null,\"message\":\"" + message + "\"}");
    }
}
