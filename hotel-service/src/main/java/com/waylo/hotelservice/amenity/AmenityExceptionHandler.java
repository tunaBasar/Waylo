package com.waylo.hotelservice.amenity;

import com.waylo.hotelservice.dto.ErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Maps amenity validation errors of every controller (search, discover, amenities) to 400 INVALID_AMENITY. */
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
public class AmenityExceptionHandler {

    @ExceptionHandler(AmenityValidationException.class)
    public ResponseEntity<ErrorResponse> handle(AmenityValidationException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ErrorResponse(
                HttpStatus.BAD_REQUEST.value(), ex.getCode(), ex.getMessage(), request.getRequestURI()));
    }
}
