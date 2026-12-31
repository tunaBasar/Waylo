package com.waylo.packagebookingservice.dto;

import com.waylo.packagebookingservice.domain.OrderItemVertical;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * POST /api/orders/package (PACKAGE-ORDER-CONTRACT.md). Each item carries the same fields as the single endpoint of its
 * vertical, flat. Fields of other verticals are ignored. Required fields per vertical are checked by the service.
 */
public record PackageOrderCreateRequest(
        @NotNull @Size(min = 1, max = 10) List<@NotNull @Valid Item> items,
        @Size(max = 50) String promoCode,
        @Size(max = 1000) String notes,
        /** LOYALTY-CONTRACT.md 3: points to spend ("Puanlarımı kullan"), multiple of 100, at most half the total; null = none. */
        @jakarta.validation.constraints.PositiveOrZero Integer loyaltyPoints,
        /** D118 (CURATED-PACKAGES-CONTRACT.md 4.4): optional curated package tag of the cart; must be PUBLISHED. */
        UUID curatedPackageId) {

    public PackageOrderCreateRequest(List<Item> items, String promoCode, String notes) {
        this(items, promoCode, notes, null, null);
    }

    public PackageOrderCreateRequest(List<Item> items, String promoCode, String notes, Integer loyaltyPoints) {
        this(items, promoCode, notes, loyaltyPoints, null);
    }

    public record Item(
            @NotNull OrderItemVertical vertical,
            UUID quoteId,
            UUID pickupBranchId, UUID returnBranchId, String category, String transmission,
            LocalDateTime pickupAt, LocalDateTime returnAt, Integer driverAge,
            String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
            String identityType, String identityNumber, String nationality,
            UUID tripId, Integer fromSeq, Integer toSeq,
            @Valid List<BusOrderCreateRequest.Passenger> passengers,
            String guestFirstName, String guestLastName,
            /** FLIGHT only: 1..9 seated passengers plus infants (D115, at most 18), one order item and hold each for
             * INTERNAL seated passengers (infants ride on their adult's item); never together with the flat fields. */
            @Size(min = 1, max = 18) List<@NotNull @Valid FlightPassenger> flightPassengers,
            /** BUS only (BUS-COMPLIANCE section 3): booking contact and KVKK consent, enforced by bus-service. */
            @Size(max = 30) String contactPhone, @Size(max = 200) String contactEmail, Boolean kvkkConsent,
            /** FLIGHT with a DUFFEL ("DFL.") offer only (DUFFEL-ADAPTER-CONTRACT.md 5): flat passenger fields, checked by the seat service. */
            @jakarta.validation.constraints.Pattern(regexp = "MALE|FEMALE") String passengerGender,
            java.time.LocalDate passengerBirthDate,
            @Size(max = 254) String passengerEmail,
            @Size(max = 20) String passengerPhone,
            @Size(max = 30) String passportNumber,
            @Size(max = 2) String passportCountry,
            java.time.LocalDate passportExpiry,
            /** FLIGHT with a DUFFEL offer only (SEAT-MAP-CONTRACT.md 6.3, per passenger since D112); INTERNAL 422 SEATS_NOT_SUPPORTED. */
            @Size(max = 18) List<@NotNull @Valid SeatChoice> seats,
            /** FLIGHT with a DUFFEL offer only (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 2): extra bags [{id, quantity}]. */
            @Size(max = 60) List<@NotNull @Valid BagChoice> bags,
            /** TOUR only (DECISIONS-3112-CONTRACT 8.3): departure, travellers and single rooms; contact in contactPhone/contactEmail. */
            com.waylo.packagebookingservice.tour.TourDtos.OrderPart tour) {
        public Item(OrderItemVertical vertical, UUID quoteId, UUID pickupBranchId, UUID returnBranchId, String category,
                    String transmission, LocalDateTime pickupAt, LocalDateTime returnAt, Integer driverAge, String offerId,
                    String seatNumber, String passengerFirstName, String passengerLastName, String identityType,
                    String identityNumber, String nationality, UUID tripId, Integer fromSeq, Integer toSeq,
                    List<BusOrderCreateRequest.Passenger> passengers, String guestFirstName, String guestLastName,
                    List<FlightPassenger> flightPassengers, String contactPhone, String contactEmail, Boolean kvkkConsent,
                    String passengerGender, java.time.LocalDate passengerBirthDate, String passengerEmail,
                    String passengerPhone, String passportNumber, String passportCountry, java.time.LocalDate passportExpiry,
                    List<SeatChoice> seats, List<BagChoice> bags) {
            this(vertical, quoteId, pickupBranchId, returnBranchId, category, transmission, pickupAt, returnAt, driverAge,
                    offerId, seatNumber, passengerFirstName, passengerLastName, identityType, identityNumber, nationality,
                    tripId, fromSeq, toSeq, passengers, guestFirstName, guestLastName, flightPassengers, contactPhone,
                    contactEmail, kvkkConsent, passengerGender, passengerBirthDate, passengerEmail, passengerPhone,
                    passportNumber, passportCountry, passportExpiry, seats, bags, null);
        }
        public Item(OrderItemVertical vertical, UUID quoteId, UUID pickupBranchId, UUID returnBranchId, String category,
                    String transmission, LocalDateTime pickupAt, LocalDateTime returnAt, Integer driverAge, String offerId,
                    String seatNumber, String passengerFirstName, String passengerLastName, String identityType,
                    String identityNumber, String nationality, UUID tripId, Integer fromSeq, Integer toSeq,
                    List<BusOrderCreateRequest.Passenger> passengers, String guestFirstName, String guestLastName,
                    List<FlightPassenger> flightPassengers, String contactPhone, String contactEmail, Boolean kvkkConsent,
                    String passengerGender, java.time.LocalDate passengerBirthDate, String passengerEmail,
                    String passengerPhone, String passportNumber, String passportCountry, java.time.LocalDate passportExpiry,
                    List<SeatChoice> seats) {
            this(vertical, quoteId, pickupBranchId, returnBranchId, category, transmission, pickupAt, returnAt, driverAge,
                    offerId, seatNumber, passengerFirstName, passengerLastName, identityType, identityNumber, nationality,
                    tripId, fromSeq, toSeq, passengers, guestFirstName, guestLastName, flightPassengers, contactPhone,
                    contactEmail, kvkkConsent, passengerGender, passengerBirthDate, passengerEmail, passengerPhone,
                    passportNumber, passportCountry, passportExpiry, seats, null);
        }

        public Item(OrderItemVertical vertical, UUID quoteId, UUID pickupBranchId, UUID returnBranchId, String category,
                    String transmission, LocalDateTime pickupAt, LocalDateTime returnAt, Integer driverAge, String offerId,
                    String seatNumber, String passengerFirstName, String passengerLastName, String identityType,
                    String identityNumber, String nationality, UUID tripId, Integer fromSeq, Integer toSeq,
                    List<BusOrderCreateRequest.Passenger> passengers, String guestFirstName, String guestLastName,
                    List<FlightPassenger> flightPassengers, String contactPhone, String contactEmail, Boolean kvkkConsent,
                    String passengerGender, java.time.LocalDate passengerBirthDate, String passengerEmail,
                    String passengerPhone, String passportNumber, String passportCountry, java.time.LocalDate passportExpiry) {
            this(vertical, quoteId, pickupBranchId, returnBranchId, category, transmission, pickupAt, returnAt, driverAge,
                    offerId, seatNumber, passengerFirstName, passengerLastName, identityType, identityNumber, nationality,
                    tripId, fromSeq, toSeq, passengers, guestFirstName, guestLastName, flightPassengers, contactPhone,
                    contactEmail, kvkkConsent, passengerGender, passengerBirthDate, passengerEmail, passengerPhone,
                    passportNumber, passportCountry, passportExpiry, null);
        }

        public Item(OrderItemVertical vertical, UUID quoteId, UUID pickupBranchId, UUID returnBranchId, String category,
                    String transmission, LocalDateTime pickupAt, LocalDateTime returnAt, Integer driverAge, String offerId,
                    String seatNumber, String passengerFirstName, String passengerLastName, String identityType,
                    String identityNumber, String nationality, UUID tripId, Integer fromSeq, Integer toSeq,
                    List<BusOrderCreateRequest.Passenger> passengers, String guestFirstName, String guestLastName,
                    List<FlightPassenger> flightPassengers, String contactPhone, String contactEmail, Boolean kvkkConsent) {
            this(vertical, quoteId, pickupBranchId, returnBranchId, category, transmission, pickupAt, returnAt, driverAge,
                    offerId, seatNumber, passengerFirstName, passengerLastName, identityType, identityNumber, nationality,
                    tripId, fromSeq, toSeq, passengers, guestFirstName, guestLastName, flightPassengers, contactPhone,
                    contactEmail, kvkkConsent, null, null, null, null, null, null, null, null);
        }

        public Item(OrderItemVertical vertical, UUID quoteId, UUID pickupBranchId, UUID returnBranchId, String category,
                    String transmission, LocalDateTime pickupAt, LocalDateTime returnAt, Integer driverAge, String offerId,
                    String seatNumber, String passengerFirstName, String passengerLastName, String identityType,
                    String identityNumber, String nationality, UUID tripId, Integer fromSeq, Integer toSeq,
                    List<BusOrderCreateRequest.Passenger> passengers, String guestFirstName, String guestLastName,
                    List<FlightPassenger> flightPassengers) {
            this(vertical, quoteId, pickupBranchId, returnBranchId, category, transmission, pickupAt, returnAt, driverAge,
                    offerId, seatNumber, passengerFirstName, passengerLastName, identityType, identityNumber, nationality,
                    tripId, fromSeq, toSeq, passengers, guestFirstName, guestLastName, flightPassengers, null, null, null);
        }
    }
}
