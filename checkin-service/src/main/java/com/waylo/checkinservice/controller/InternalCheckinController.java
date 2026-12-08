package com.waylo.checkinservice.controller;

import com.waylo.checkinservice.domain.CheckinStatus;
import com.waylo.checkinservice.repository.CheckinRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * Service-to-service read for package-booking-service (D67-D71): has any flight item of this order completed online
 * check-in? Behind the signed service token (waylo.service-auth route /internal/checkins), never routed by the gateway.
 */
@RestController
@RequestMapping("/internal/checkins")
public class InternalCheckinController {

    /** Check-in done and not undone: checked in, boarding pass issued or boarded. */
    static final List<CheckinStatus> COMPLETED = List.of(CheckinStatus.CHECKED_IN, CheckinStatus.BOARDING_PASS_ISSUED, CheckinStatus.BOARDED);

    private final CheckinRepository repository;

    public InternalCheckinController(CheckinRepository repository) {
        this.repository = repository;
    }

    @GetMapping("/orders/{orderId}/checked-in")
    public OrderCheckedIn checkedIn(@PathVariable UUID orderId) {
        return new OrderCheckedIn(repository.existsByOrderIdAndStatusIn(orderId, COMPLETED));
    }

    public record OrderCheckedIn(boolean checkedIn) {}
}
