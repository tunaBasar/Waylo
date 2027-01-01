package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.exception.ResourceNotFoundException;
import com.waylo.carrentalservice.repository.RentalRepository;
import com.waylo.carrentalservice.repository.RentalReturnRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

/**
 * s2-3 (01.01.2027, #ef3c41d0): the real handover state of a rental for package-booking-service, read only. Its cancel
 * guard asks it before money moves, and its reconcile job repairs an order whose scan was lost after the pickup here.
 */
@Service
public class RentalStateService {

    public record RentalState(UUID rentalId, String status, Instant pickedUpAt, Instant returnedAt) {}

    private final RentalRepository rentals;
    private final RentalReturnRepository returns;

    public RentalStateService(RentalRepository rentals, RentalReturnRepository returns) {
        this.rentals = rentals;
        this.returns = returns;
    }

    @Transactional(readOnly = true)
    public RentalState state(UUID rentalId) {
        var r = rentals.findById(rentalId).orElseThrow(() -> new ResourceNotFoundException("Rental not found: " + rentalId));
        Instant returned = returns.findFirstByRentalIdOrderByVersionDesc(rentalId).map(v -> v.returnedAt).orElse(null);
        return new RentalState(r.id, r.status.name(), r.pickedUpAt, returned);
    }
}
