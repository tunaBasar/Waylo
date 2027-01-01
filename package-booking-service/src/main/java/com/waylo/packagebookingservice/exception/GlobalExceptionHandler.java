package com.waylo.packagebookingservice.exception;

import com.waylo.packagebookingservice.dto.ErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.stream.Collectors;

import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.dao.DataIntegrityViolationException;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleResourceNotFound(ResourceNotFoundException ex,
                                                                 HttpServletRequest request) {
        log.warn("Resource not found: {}", ex.getMessage());
        var response = new ErrorResponse(
                HttpStatus.NOT_FOUND.value(),
                "NOT_FOUND",
                ex.getMessage(),
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(response);
    }

    @ExceptionHandler(AuthenticationRequiredException.class)
    public ResponseEntity<ErrorResponse> handleAuthenticationRequired(AuthenticationRequiredException ex,
                                                                       HttpServletRequest request) {
        var response = new ErrorResponse(
                HttpStatus.UNAUTHORIZED.value(),
                "UNAUTHORIZED",
                ex.getMessage(),
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(response);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ErrorResponse> handleAccessDenied(AccessDeniedException ex,
                                                              HttpServletRequest request) {
        var response = new ErrorResponse(
                HttpStatus.FORBIDDEN.value(),
                ex.getCode(),
                ex.getMessage(),
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(response);
    }

    @ExceptionHandler(AuthorizationUnavailableException.class)
    public ResponseEntity<ErrorResponse> handleAuthorizationUnavailable(AuthorizationUnavailableException ex,
                                                                         HttpServletRequest request) {
        var response = new ErrorResponse(
                HttpStatus.SERVICE_UNAVAILABLE.value(),
                "AUTHORIZATION_UNAVAILABLE",
                ex.getMessage(),
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(response);
    }

    @ExceptionHandler(org.springframework.orm.ObjectOptimisticLockingFailureException.class)
    public ResponseEntity<ErrorResponse> handleOptimisticLocking(org.springframework.orm.ObjectOptimisticLockingFailureException ex,
                                                                  HttpServletRequest request) {
        log.warn("Optimistic locking failure");
        var response = new ErrorResponse(
                HttpStatus.CONFLICT.value(),
                "CONCURRENT_MODIFICATION",
                "Resource was modified concurrently, retry",
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.CONFLICT).body(response);
    }

    @ExceptionHandler(DuplicateResourceException.class)
    public ResponseEntity<ErrorResponse> handleDuplicateResource(DuplicateResourceException ex,
                                                                  HttpServletRequest request) {
        log.warn("Duplicate resource: {}", ex.getMessage());
        var response = new ErrorResponse(
                HttpStatus.CONFLICT.value(),
                "CONFLICT",
                ex.getMessage(),
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.CONFLICT).body(response);
    }

    @ExceptionHandler(OrderExpiredException.class)
    public ResponseEntity<ErrorResponse> handleOrderExpired(OrderExpiredException ex, HttpServletRequest request) {
        log.warn("Order expired: {}", ex.getMessage());
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ErrorResponse(
                HttpStatus.CONFLICT.value(), "ORDER_EXPIRED", ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(CheckinStateException.class)
    public ResponseEntity<ErrorResponse> handleCheckinState(CheckinStateException ex, HttpServletRequest request) {
        log.warn("Cancel refused [{}]: {}", ex.getCode(), ex.getMessage());
        return ResponseEntity.status(ex.getStatus()).body(new ErrorResponse(ex.getStatus().value(), ex.getCode(), ex.getMessage(),
                request.getRequestURI()));
    }

    /** D118 (CURATED-PACKAGES-CONTRACT.md 4.6): PACKAGE_INVALID carries details.field. */
    @ExceptionHandler(CuratedPackageException.class)
    public ResponseEntity<ErrorResponse> handleCuratedPackage(CuratedPackageException ex, HttpServletRequest request) {
        log.warn("Curated package rule [{}]: {}", ex.getCode(), ex.getMessage());
        java.util.Map<String, Object> details = ex.getField() == null ? null : java.util.Map.of("field", ex.getField());
        return ResponseEntity.status(ex.getStatus()).body(new ErrorResponse(ex.getStatus(), ex.getCode(), ex.getMessage(),
                request.getRequestURI(), details));
    }

    @ExceptionHandler(SplitException.class)
    public ResponseEntity<ErrorResponse> handleSplit(SplitException ex, HttpServletRequest request) {
        log.warn("Split rule [{}]: {}", ex.getCode(), ex.getMessage());
        return ResponseEntity.status(ex.getStatus()).body(new ErrorResponse(ex.getStatus(), ex.getCode(), ex.getMessage(),
                request.getRequestURI()));
    }

    @ExceptionHandler(BusinessRuleException.class)
    public ResponseEntity<ErrorResponse> handleBusinessRule(BusinessRuleException ex,
                                                             HttpServletRequest request) {
        log.warn("Business rule violation [{}]: {}", ex.getRuleCode(), ex.getMessage());
        var response = new ErrorResponse(
                HttpStatus.UNPROCESSABLE_ENTITY.value(),
                ex.getRuleCode(),
                ex.getMessage(),
                request.getRequestURI(),
                ex.getDetails()
        );
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(response);
    }

    /** Package order: same status and code as the cause, plus the failing item index. */
    @ExceptionHandler(PackageItemFailedException.class)
    public ResponseEntity<java.util.Map<String, Object>> handlePackageItemFailed(PackageItemFailedException ex,
                                                                                   HttpServletRequest request) {
        RuntimeException c = (RuntimeException) ex.getCause();
        ResponseEntity<ErrorResponse> r;
        if (c instanceof HotelRejectedException e) r = handleHotelRejected(e, request);
        else if (c instanceof CarRejectedException e) r = handleCarRejected(e, request);
        else if (c instanceof FlightRejectedException e) r = handleFlightRejected(e, request);
        else if (c instanceof BusRejectedException e) r = handleBusRejected(e, request);
        else if (c instanceof InvalidIdentityException e) r = handleInvalidIdentity(e, request);
        else if (c instanceof BusinessRuleException e) r = handleBusinessRule(e, request);
        else if (c instanceof SplitException e) r = handleSplit(e, request);
        else if (c instanceof PricingUnavailableException e) r = handlePricingUnavailable(e, request);
        else if (c instanceof GuestNameInvalidException e) r = handleGuestNameInvalid(e, request);
        else if (c instanceof IllegalArgumentException e) r = handleIllegalArgument(e, request);
        else if (c instanceof HotelUnavailableException || c instanceof feign.FeignException) r = handleHotelUnavailable(c, request);
        else r = handleGeneric(c, request);
        ErrorResponse b = r.getBody();
        var body = new java.util.LinkedHashMap<String, Object>();
        body.put("status", b.status());
        body.put("error", b.error());
        body.put("message", "Item " + ex.getItemIndex() + ": " + (ex.getPart() == null ? "" : ex.getPart() + ": ") + b.message());
        body.put("path", b.path());
        body.put("timestamp", b.timestamp());
        body.put("itemIndex", ex.getItemIndex());
        return ResponseEntity.status(r.getStatusCode()).body(body);
    }

    @ExceptionHandler(VoucherException.class)
    public ResponseEntity<java.util.Map<String, Object>> handleVoucher(VoucherException ex, HttpServletRequest request) {
        log.warn("Voucher redemption refused [{}]", ex.getCode());
        var body = new java.util.LinkedHashMap<String, Object>();
        body.put("status", ex.getStatus().value());
        body.put("error", ex.getCode());
        body.put("message", ex.getCode());
        body.put("path", request.getRequestURI());
        body.put("timestamp", java.time.Instant.now());
        if (ex.getRedeemedAt() != null) body.put("redeemedAt", ex.getRedeemedAt());
        if (ex.getValidFrom() != null) body.put("validFrom", ex.getValidFrom());
        if (ex.getValidUntil() != null) body.put("validUntil", ex.getValidUntil());
        if (ex.getHotelName() != null) body.put("hotelName", ex.getHotelName());
        return ResponseEntity.status(ex.getStatus()).body(body);
    }

    @ExceptionHandler(PricingUnavailableException.class)
    public ResponseEntity<ErrorResponse> handlePricingUnavailable(PricingUnavailableException ex, HttpServletRequest request) {
        log.error("Pricing service unavailable: {}", ex.getMessage());
        var response = new ErrorResponse(HttpStatus.SERVICE_UNAVAILABLE.value(), "PRICING_UNAVAILABLE",
                "Promo code could not be checked right now, please retry", request.getRequestURI());
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(response);
    }

    @ExceptionHandler(PaymentUnavailableException.class)
    public ResponseEntity<ErrorResponse> handlePaymentUnavailable(PaymentUnavailableException ex, HttpServletRequest request) {
        log.error("Payment service unavailable: {}", ex.getMessage());
        var response = new ErrorResponse(HttpStatus.SERVICE_UNAVAILABLE.value(), "PAYMENT_SERVICE_UNAVAILABLE",
                "Payment service is temporarily unavailable, please retry", request.getRequestURI());
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(response);
    }

    @ExceptionHandler({HotelUnavailableException.class, feign.FeignException.class})
    public ResponseEntity<ErrorResponse> handleHotelUnavailable(RuntimeException ex,
                                                                 HttpServletRequest request) {
        log.error("Hotel service unavailable: {}", ex.getMessage());
        var response = new ErrorResponse(
                HttpStatus.SERVICE_UNAVAILABLE.value(),
                "HOTEL_SERVICE_UNAVAILABLE",
                "Hotel service is temporarily unavailable, please retry",
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(response);
    }

    /** hotel 404 -> 404, inventory/hold-state conflicts -> 409, other hotel business errors (expired, not owner) -> 422. Hotel code is passed through. */
    @ExceptionHandler(HotelRejectedException.class)
    public ResponseEntity<ErrorResponse> handleHotelRejected(HotelRejectedException ex,
                                                              HttpServletRequest request) {
        log.warn("Hotel service rejected request [{}]: {}", ex.getCode(), ex.getMessage());
        HttpStatus status;
        if (ex.getHotelStatus() == 404) {
            status = HttpStatus.NOT_FOUND;
        } else if (java.util.Set.of("INVENTORY_UNAVAILABLE", "QUOTE_ALREADY_HELD", "IDEMPOTENCY_CONFLICT")
                .contains(ex.getCode())) {
            status = HttpStatus.CONFLICT;
        } else {
            status = HttpStatus.UNPROCESSABLE_ENTITY;
        }
        var response = new ErrorResponse(status.value(), ex.getCode(), ex.getMessage(), request.getRequestURI());
        return ResponseEntity.status(status).body(response);
    }

    @ExceptionHandler(FlightRejectedException.class)
    public ResponseEntity<ErrorResponse> handleFlightRejected(FlightRejectedException ex, HttpServletRequest request) {
        HttpStatus status = switch (ex.getFlightStatus()) {
            case 409 -> HttpStatus.CONFLICT;
            case 404 -> HttpStatus.NOT_FOUND;
            case 400 -> HttpStatus.BAD_REQUEST;
            case 503 -> HttpStatus.SERVICE_UNAVAILABLE;
            default -> HttpStatus.UNPROCESSABLE_ENTITY;
        };
        var response = new ErrorResponse(status.value(), ex.getCode(), ex.getMessage(), request.getRequestURI());
        return ResponseEntity.status(status).body(response);
    }

    @ExceptionHandler(BusRejectedException.class)
    public ResponseEntity<ErrorResponse> handleBusRejected(BusRejectedException ex, HttpServletRequest request) {
        HttpStatus status = ex.getBusStatus() == 409 ? HttpStatus.CONFLICT
                : ex.getBusStatus() == 400 ? HttpStatus.BAD_REQUEST : HttpStatus.UNPROCESSABLE_ENTITY;
        var response = new ErrorResponse(status.value(), ex.getCode(), ex.getMessage(), request.getRequestURI());
        return ResponseEntity.status(status).body(response);
    }

    @ExceptionHandler(InvalidIdentityException.class)
    public ResponseEntity<ErrorResponse> handleInvalidIdentity(InvalidIdentityException ex, HttpServletRequest request) {
        var response = new ErrorResponse(HttpStatus.BAD_REQUEST.value(), ex.getCode(), ex.getMessage(), request.getRequestURI());
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(response);
    }

    @ExceptionHandler(CarRejectedException.class)
    public ResponseEntity<ErrorResponse> handleCarRejected(CarRejectedException ex, HttpServletRequest request) {
        HttpStatus status = ex.getCarStatus() == 409 ? HttpStatus.CONFLICT : HttpStatus.UNPROCESSABLE_ENTITY;
        var response = new ErrorResponse(status.value(), ex.getCode(), ex.getMessage(), request.getRequestURI());
        return ResponseEntity.status(status).body(response);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidation(MethodArgumentNotValidException ex,
                                                           HttpServletRequest request) {
        String message = ex.getBindingResult().getFieldErrors().stream()
                .map(fe -> fe.getField() + ": " + fe.getDefaultMessage())
                .collect(Collectors.joining(", "));
        log.warn("Validation failed: {}", message);
        var response = new ErrorResponse(
                HttpStatus.BAD_REQUEST.value(),
                "VALIDATION_ERROR",
                message,
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(response);
    }

    @ExceptionHandler(GuestNameInvalidException.class)
    public ResponseEntity<ErrorResponse> handleGuestNameInvalid(GuestNameInvalidException ex, HttpServletRequest request) {
        var response = new ErrorResponse(HttpStatus.BAD_REQUEST.value(), "GUEST_NAME_INVALID", ex.getMessage(),
                request.getRequestURI());
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(response);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleIllegalArgument(IllegalArgumentException ex,
                                                                HttpServletRequest request) {
        log.warn("Illegal argument: {}", ex.getMessage());
        var response = new ErrorResponse(
                HttpStatus.BAD_REQUEST.value(),
                "BAD_REQUEST",
                ex.getMessage(),
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(response);
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ErrorResponse> handleMissingParameter(MissingServletRequestParameterException ex,
                                                                HttpServletRequest request) {
        log.warn("Missing parameter: {}", ex.getParameterName());
        var response = new ErrorResponse(
                HttpStatus.BAD_REQUEST.value(),
                "BAD_REQUEST",
                "Missing required parameter: " + ex.getParameterName(),
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(response);
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex,
                                                            HttpServletRequest request) {
        log.warn("Type mismatch: {}", ex.getName());
        var response = new ErrorResponse(
                HttpStatus.BAD_REQUEST.value(),
                "BAD_REQUEST",
                "Invalid value for parameter: " + ex.getName(),
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(response);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ErrorResponse> handleMessageNotReadable(HttpMessageNotReadableException ex,
                                                                   HttpServletRequest request) {
        log.warn("Message not readable: {}", ex.getMessage());
        var response = new ErrorResponse(
                HttpStatus.BAD_REQUEST.value(),
                "BAD_REQUEST",
                "Request body is not readable",
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(response);
    }

    @ExceptionHandler(org.springframework.web.HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleMethodNotAllowed(
            org.springframework.web.HttpRequestMethodNotSupportedException ex,
            HttpServletRequest request) {
        log.warn("Method not allowed: {}", ex.getMethod());
        var response = new ErrorResponse(
                HttpStatus.METHOD_NOT_ALLOWED.value(),
                "METHOD_NOT_ALLOWED",
                ex.getMessage(),
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED).body(response);
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ErrorResponse> handleNoResourceFound(NoResourceFoundException ex,
                                                               HttpServletRequest request) {
        log.warn("No resource found: {}", ex.getMessage());
        var response = new ErrorResponse(
                HttpStatus.NOT_FOUND.value(),
                "NOT_FOUND",
                ex.getMessage(),
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(response);
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ErrorResponse> handleDataIntegrityViolation(DataIntegrityViolationException ex,
                                                                      HttpServletRequest request) {
        log.warn("Data integrity violation: {}", ex.getMessage());
        var response = new ErrorResponse(
                HttpStatus.CONFLICT.value(),
                "CONFLICT",
                "A constraint violation occurred. The request could not be processed.",
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.CONFLICT).body(response);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleGeneric(Exception ex,
                                                        HttpServletRequest request) {
        log.error("Unexpected error at {}: {}", request.getRequestURI(), ex.getMessage(), ex);
        var response = new ErrorResponse(
                HttpStatus.INTERNAL_SERVER_ERROR.value(),
                "INTERNAL_SERVER_ERROR",
                "An unexpected error occurred",
                request.getRequestURI()
        );
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(response);
    }
}
