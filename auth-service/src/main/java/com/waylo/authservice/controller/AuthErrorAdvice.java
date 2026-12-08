package com.waylo.authservice.controller;

import com.waylo.authservice.dto.ApiResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;

import java.util.stream.Collectors;

@RestControllerAdvice(assignableTypes = {AuthController.class, OrganizationController.class, RoleGrantController.class, MeController.class})
public class AuthErrorAdvice {

    @ExceptionHandler(org.springframework.web.bind.MissingRequestHeaderException.class)
    public ResponseEntity<ApiResponse<Void>> handleMissingHeader(
            org.springframework.web.bind.MissingRequestHeaderException ex) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(ApiResponse.error("Authentication required"));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiResponse<Void>> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        return ResponseEntity.badRequest().body(ApiResponse.error("Invalid request"));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ApiResponse<Void>> handleResponseStatus(ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode())
                .body(ex.getReason() != null && ex.getReason().matches("^[A-Z_]+$")
                        ? ApiResponse.error(ex.getReason(), ex.getReason())
                        : ApiResponse.error(ex.getReason()));
    }

    @ExceptionHandler(com.waylo.authservice.service.CodeResendTooSoonException.class)
    public ResponseEntity<ApiResponse<java.util.Map<String, Long>>> handleCodeResendTooSoon(
            com.waylo.authservice.service.CodeResendTooSoonException ex) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header("Retry-After", String.valueOf(ex.getSecondsLeft()))
                .body(new ApiResponse<>(false, ex.getMessage(),
                        java.util.Map.of("retryAfterSeconds", ex.getSecondsLeft()),
                        com.waylo.authservice.service.CodeResendTooSoonException.CODE));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<Void>> handleMethodArgumentNotValid(MethodArgumentNotValidException ex) {
        String fieldMessages = ex.getFieldErrors().stream()
                .map(fe -> fe.getField() + ": " + fe.getDefaultMessage())
                .collect(Collectors.joining("; "));
        return ResponseEntity.badRequest().body(ApiResponse.error(fieldMessages));
    }
}
