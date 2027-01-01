package com.waylo.hotelservice.discovery;

import com.waylo.hotelservice.dto.ErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Maps discovery validation errors to 400 with their own error code (same ErrorResponse shape). */
@RestControllerAdvice(assignableTypes = {HotelDiscoveryController.class, com.waylo.hotelservice.controller.InternalCityStayController.class})
@Order(Ordered.HIGHEST_PRECEDENCE)
public class DiscoveryExceptionHandler {

    @ExceptionHandler(DiscoveryValidationException.class)
    public ResponseEntity<ErrorResponse> handle(DiscoveryValidationException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ErrorResponse(
                HttpStatus.BAD_REQUEST.value(), ex.getCode(), ex.getMessage(), request.getRequestURI()));
    }
}
