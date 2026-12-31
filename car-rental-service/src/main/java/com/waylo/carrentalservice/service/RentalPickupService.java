package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.domain.Rental;
import com.waylo.carrentalservice.domain.RentalStatus;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.exception.ResourceNotFoundException;
import com.waylo.carrentalservice.repository.RentalRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

/**
 * DECISIONS-3112 1.1: the QR scan of a car item marks the rental picked up instead of releasing the escrow. Called by
 * package-booking-service inside the scan; a refusal (422 with a code) makes the scan roll back. Idempotent: a second
 * call for a picked up rental answers with the recorded pickup and changes nothing but missing optional values.
 */
@Service
public class RentalPickupService {

    public static final String PICKED_UP_TEXT = "Araç teslim alındı, kiralama iptal edilemez.";

    public record PickupRequest(Integer odometer, Integer fuel) { }

    public record PickupResponse(UUID rentalId, Instant pickedUpAt, Integer pickupOdometer, Integer pickupFuel,
                                 boolean alreadyPickedUp) {
        static PickupResponse of(Rental r, boolean already) {
            return new PickupResponse(r.id, r.pickedUpAt, r.pickupOdometer, r.pickupFuel, already);
        }
    }

    private final RentalRepository rentals;
    private final Clock clock;

    public RentalPickupService(RentalRepository rentals, Clock clock) {
        this.rentals = rentals;
        this.clock = clock;
    }

    @Transactional
    public PickupResponse pickup(UUID rentalId, PickupRequest req) {
        Integer odometer = req == null ? null : req.odometer();
        Integer fuel = req == null ? null : req.fuel();
        if (odometer != null && odometer < 0) throw new BusinessRuleException("INVALID_ODOMETER", "Kilometre 0 veya daha büyük olmalı.");
        if (fuel != null && (fuel < 0 || fuel > 8)) throw new BusinessRuleException("INVALID_FUEL", "Yakıt 0 ile 8 arasında olmalı.");
        Rental r = rentals.findById(rentalId).orElseThrow(() -> new ResourceNotFoundException("Rental not found: " + rentalId));
        if (r.status != RentalStatus.CONFIRMED) {
            throw new BusinessRuleException("RENTAL_NOT_CONFIRMED", "Bu kiralama teslim edilemez.");
        }
        boolean already = r.pickedUpAt != null;
        if (!already) {
            checkForPickup(r);
            r.pickedUpAt = clock.instant();
        }
        if (r.pickupOdometer == null && odometer != null) r.pickupOdometer = odometer;
        if (r.pickupFuel == null && fuel != null) r.pickupFuel = fuel;
        return PickupResponse.of(rentals.saveAndFlush(r), already);
    }

    /**
     * Seam with lane ehliyet (DECISIONS-3112 2.3): LicenceRules.checkForPickup(Rental) is connected here at integration.
     * It throws a BusinessRuleException with a code when the pickup must be refused; the scan then rolls back.
     */
    void checkForPickup(Rental r) {
        // connected at integration: LicenceRules.checkForPickup(r);
    }

    /** True when the rental was handed over; such a rental cannot be released (cancelled) any more. */
    @Transactional(readOnly = true)
    public boolean isPickedUp(UUID rentalId) {
        return rentals.findById(rentalId).map(r -> r.pickedUpAt != null).orElse(false);
    }
}
