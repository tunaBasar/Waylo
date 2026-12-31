package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.dto.ErrorResponse;
import com.waylo.paymentservice.exception.BusinessRuleException;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.UUID;

/**
 * DECISIONS-3112 6.4: before a whole-order intent. {@code waylo.legal.require-acceptance} (env WAYLO_LEGAL_REQUIRE_ACCEPTANCE,
 * the same switch as in package-booking, default false while the texts are drafts):
 * off: package-booking's answer decides as before, a failed check lets the payment go on (logged);
 * on: no stored acceptance refuses with 422 LEGAL_ACCEPTANCE_REQUIRED, a check that cannot be made refuses with 503.
 */
@Component
public class LegalAcceptanceGuard {

    private static final Logger log = LoggerFactory.getLogger(LegalAcceptanceGuard.class);
    public static final String REQUIRED_CODE = "LEGAL_ACCEPTANCE_REQUIRED";
    public static final String UNAVAILABLE_TEXT = "Onayınız şu anda doğrulanamadı, ödeme alınmadı. Lütfen tekrar deneyin.";

    /** The check could not be made while the switch is on. */
    public static class UnavailableException extends RuntimeException {
        public UnavailableException() { super(UNAVAILABLE_TEXT); }
    }

    private final OrderClient orderClient;
    private final boolean required;

    public LegalAcceptanceGuard(OrderClient orderClient, @Value("${waylo.legal.require-acceptance:${WAYLO_LEGAL_REQUIRE_ACCEPTANCE:false}}") boolean required) {
        this.orderClient = orderClient;
        this.required = required;
    }

    public void check(UUID userId, UUID orderId) {
        OrderClient.LegalAcceptanceDto dto;
        try {
            var env = orderClient.legalAcceptance(orderId, userId);
            dto = env == null ? null : env.data();
        } catch (RuntimeException e) {
            log.warn("Legal acceptance check failed for order {}: {}", orderId, e.toString());
            dto = null;
        }
        if (dto == null) {
            if (required) throw new UnavailableException();
            return;
        }
        if ((required || dto.required()) && !dto.accepted()) {
            throw new BusinessRuleException(REQUIRED_CODE,
                    "The pre-information form and the distance sales contract must be accepted before paying");
        }
    }

    /** 503 with the Turkish text for the unavailable check (ahead of the generic handler). */
    @RestControllerAdvice
    @Order(Ordered.HIGHEST_PRECEDENCE)
    public static class Advice {
        @ExceptionHandler(UnavailableException.class)
        public ResponseEntity<ErrorResponse> unavailable(UnavailableException ex, HttpServletRequest request) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(new ErrorResponse(503, "LEGAL_ACCEPTANCE_UNAVAILABLE", ex.getMessage(), request.getRequestURI()));
        }
    }
}
