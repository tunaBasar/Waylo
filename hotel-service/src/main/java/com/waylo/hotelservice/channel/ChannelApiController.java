package com.waylo.hotelservice.channel;

import com.waylo.hotelservice.channel.ChannelDtos.AvailabilityUpdate;
import com.waylo.hotelservice.channel.ChannelDtos.AvailabilityView;
import com.waylo.hotelservice.channel.ChannelDtos.Envelope;
import com.waylo.hotelservice.channel.ChannelDtos.ErrorBody;
import com.waylo.hotelservice.channel.ChannelDtos.HotelView;
import com.waylo.hotelservice.channel.ChannelDtos.RateUpdate;
import com.waylo.hotelservice.channel.ChannelDtos.RateView;
import com.waylo.hotelservice.channel.ChannelDtos.ReservationView;
import com.waylo.hotelservice.channel.ChannelKeyService.Principal;
import com.waylo.hotelservice.exception.BusinessRuleException;
import com.waylo.hotelservice.exception.ConflictException;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Channel API v1 (D123 4.4, docs/CHANNEL-API.md). Authenticated only by the X-Api-Key header; identity headers are
 * refused by {@link ChannelIdentityHeaderFilter} and never read here. Errors are English with a stable code.
 */
@RestController
@RequestMapping("/api/channel/v1")
public class ChannelApiController {

    private static final Logger log = LoggerFactory.getLogger(ChannelApiController.class);
    public static final String KEY_HEADER = "X-Api-Key";

    private final ChannelKeyService keys;
    private final ChannelService channel;

    public ChannelApiController(ChannelKeyService keys, ChannelService channel) {
        this.keys = keys;
        this.channel = channel;
    }

    private Principal auth(String rawKey, ChannelPermission permission) {
        Principal p = keys.authenticate(rawKey);
        if (permission != null) {
            ChannelService.require(p, permission);
        }
        keys.touch(p.keyId());
        return p;
    }

    @GetMapping("/hotels")
    public Envelope<List<HotelView>> hotels(@RequestHeader(value = KEY_HEADER, required = false) String key) {
        Principal p = auth(key, null);
        return Envelope.of(channel.hotels(p));
    }

    @GetMapping("/hotels/{hotelId}/availability")
    public Envelope<List<AvailabilityView>> availability(
            @RequestHeader(value = KEY_HEADER, required = false) String key, @PathVariable UUID hotelId,
            @RequestParam("from") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam("to") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        Principal p = auth(key, ChannelPermission.AVAILABILITY_READ);
        return Envelope.of(channel.availability(p, hotelId, from, to));
    }

    @PutMapping("/hotels/{hotelId}/availability")
    public Envelope<List<AvailabilityView>> updateAvailability(
            @RequestHeader(value = KEY_HEADER, required = false) String key, @PathVariable UUID hotelId,
            @Valid @RequestBody AvailabilityUpdate body) {
        Principal p = auth(key, ChannelPermission.AVAILABILITY_WRITE);
        return Envelope.of(channel.updateAvailability(p, hotelId, body.items()));
    }

    @GetMapping("/hotels/{hotelId}/rates")
    public Envelope<List<RateView>> rates(
            @RequestHeader(value = KEY_HEADER, required = false) String key, @PathVariable UUID hotelId,
            @RequestParam("from") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam("to") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        Principal p = auth(key, ChannelPermission.RATES_READ);
        return Envelope.of(channel.rates(p, hotelId, from, to));
    }

    @PutMapping("/hotels/{hotelId}/rates")
    public Envelope<List<RateView>> updateRates(
            @RequestHeader(value = KEY_HEADER, required = false) String key, @PathVariable UUID hotelId,
            @Valid @RequestBody RateUpdate body) {
        Principal p = auth(key, ChannelPermission.RATES_WRITE);
        return Envelope.of(channel.updateRates(p, hotelId, body.items()));
    }

    @GetMapping("/reservations")
    public Envelope<List<ReservationView>> reservations(
            @RequestHeader(value = KEY_HEADER, required = false) String key,
            @RequestParam(value = "since", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant since,
            @RequestParam(value = "cursor", required = false) String cursor) {
        Principal p = auth(key, ChannelPermission.RESERVATIONS_READ);
        ChannelService.Page page = channel.reservations(p, since, cursor);
        return new Envelope<>(page.items(), page.nextCursor());
    }

    // ---- errors: English, {"error":{"code","message"}}; the key is never part of a message or a log line ----

    @ExceptionHandler(ChannelAuthException.class)
    public ResponseEntity<ErrorBody> auth(ChannelAuthException e) {
        return ResponseEntity.status(e.isForbidden() ? HttpStatus.FORBIDDEN : HttpStatus.UNAUTHORIZED)
                .body(ErrorBody.of(e.getCode(), e.getMessage()));
    }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ErrorBody> notFound(ResourceNotFoundException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ErrorBody.of("NOT_FOUND", "Hotel or room type not found"));
    }

    @ExceptionHandler(BusinessRuleException.class)
    public ResponseEntity<ErrorBody> rule(BusinessRuleException e) {
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(ErrorBody.of(e.getRuleCode(), e.getMessage()));
    }

    @ExceptionHandler({ConflictException.class, OptimisticLockingFailureException.class})
    public ResponseEntity<ErrorBody> conflict(RuntimeException e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ErrorBody.of("CONFLICT", "The data changed at the same time, retry the request"));
    }

    @ExceptionHandler({IllegalArgumentException.class, MethodArgumentNotValidException.class, HttpMessageNotReadableException.class,
            MissingServletRequestParameterException.class, MethodArgumentTypeMismatchException.class})
    public ResponseEntity<ErrorBody> badRequest(Exception e) {
        String msg = e instanceof IllegalArgumentException ? e.getMessage()
                : e instanceof MethodArgumentNotValidException v && v.getBindingResult().getFieldError() != null
                ? v.getBindingResult().getFieldError().getField() + " " + v.getBindingResult().getFieldError().getDefaultMessage()
                : "The request is not valid";
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(ErrorBody.of("BAD_REQUEST", msg));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorBody> unexpected(Exception e) {
        log.error("Channel API error: {}", e.getClass().getSimpleName());
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(ErrorBody.of("INTERNAL_ERROR", "Unexpected error"));
    }
}
