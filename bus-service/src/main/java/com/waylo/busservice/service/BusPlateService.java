package com.waylo.busservice.service;

import com.waylo.busservice.exception.ResourceNotFoundException;
import com.waylo.busservice.repository.BookingRepository;
import com.waylo.busservice.repository.BusRepository;
import com.waylo.busservice.repository.TripRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * y10-3 (01.01.2027): the plate of the bus assigned to the trip of a booking, read when the order is shown (the company
 * may change the bus), for package-booking-service only. Null when no bus is known.
 */
@Service
public class BusPlateService {

    public record Plate(UUID bookingId, String plate) { }

    private final BookingRepository bookings;
    private final TripRepository trips;
    private final BusRepository buses;

    public BusPlateService(BookingRepository bookings, TripRepository trips, BusRepository buses) {
        this.bookings = bookings;
        this.trips = trips;
        this.buses = buses;
    }

    @Transactional(readOnly = true)
    public Plate plate(UUID bookingId) {
        var b = bookings.findById(bookingId).orElseThrow(() -> new ResourceNotFoundException("Booking not found: " + bookingId));
        String plate = trips.findById(b.tripId).flatMap(t -> t.busId == null ? java.util.Optional.empty() : buses.findById(t.busId))
                .map(bus -> bus.plateNumber).orElse(null);
        return new Plate(bookingId, plate);
    }
}
