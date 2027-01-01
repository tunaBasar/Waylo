package com.waylo.packagebookingservice.dto;

import com.waylo.packagebookingservice.domain.OrderItemVertical;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

public record OrderItemResponse(
        UUID id,
        UUID orderId,
        OrderItemVertical vertical,
        UUID supplierOrganizationId,
        UUID productRef,
        UUID fulfillmentRef,
        String description,
        BigDecimal unitAmount,
        int quantity,
        BigDecimal subtotal,
        String currency,
        Instant createdAt,
        LocalDateTime pickupAt,
        LocalDateTime returnAt,
        FlightItemDetails flight,
        BigDecimal grossAmount,
        BigDecimal discountAmount,
        String discountFundedBy,
        BigDecimal netAmount,
        BigDecimal taxAmount,
        String promoCode,
        String cancellationPolicy,
        Integer cancelFreeHoursBefore,
        String cancelOutcome,
        BigDecimal refundAmount,
        /** Last instant of a full refund: FREE_UNTIL = serviceStart - hours, FREE_CANCELLATION = serviceStart, NON_REFUNDABLE or unknown start = null. */
        Instant freeCancellationUntil,
        /** Hotel stay guests (null for other verticals and legacy rows); lead guest name is in flight-style passenger fields of the item. */
        Integer adults,
        Integer childrenCount,
        String guestFirstName,
        String guestLastName,
        /** Taxes inside the paid price, [{type, rate, amount}] as kept at the sale; null when no rate applied. */
        JsonNode taxLines,
        /** BUS-COMPLIANCE section 5.2: "Açık bilet" coupon code of a late bus cancellation, else null. */
        String openTicketCode,
        /** FLIGHT-AGENT-CONTRACT.md section 1: service fee of this passenger leg on top of the fare, never refunded on a customer cancel. */
        BigDecimal serviceFeeAmount,
        /** LOYALTY-CONTRACT.md 3.3: points spent on this item (their TL is inside discountAmount), null = none. */
        Integer loyaltyPoints,
        /** DUFFEL-ADAPTER-CONTRACT.md 6 (D93): international flight, shown with taxNote instead of KDV lines. */
        boolean international,
        /** "Uluslararası taşımacılık KDV'den istisnadır (KDV Kanunu md. 14)." for an international flight, else null. */
        String taxNote,
        /** fox 08.12: PENDING while a DUFFEL ticket is being issued, then TICKETED or FAILED; null for every other item. */
        String ticketingStatus,
        /** "Biletiniz kesiliyor. Birkaç dakika içinde e-postayla bildireceğiz." while PENDING, else null. */
        String ticketingMessage,
        /** fox 08.12: DUFFEL item booked with a test key ("Test modu: gerçek bilet kesilmez"); false otherwise. */
        boolean testMode,
        /** NEXT-TRIP-CONTRACT 1 (D117): hotel stay dates (yyyy-MM-dd); null for other verticals. */
        LocalDate checkIn,
        LocalDate checkOut,
        /** BOOKING-DOCUMENT-CONTRACT 4 (D120): the hold's hotel (HOTEL items); null elsewhere and on old rows. */
        UUID hotelId,
        /** D120: pickup branch of a CAR item (= productRef); null elsewhere. */
        UUID pickupBranchId,
        /** D120: return branch of a CAR item; null elsewhere and on old rows. */
        UUID returnBranchId,
        /** DECISIONS-3112 8 (V39): TOUR items only, snapshot at the sale: the tour, the agency's name and TÜRSAB number. */
        UUID tourId,
        String agencyName,
        String tursabNumber,
        /** TOUR (V38): travellers [{name, type ADULT|CHILD}], no identity. V40: meeting point snapshot, may be null. */
        JsonNode tourTravellers,
        String tourMeetingPoint,
        /** D121 (V41): who sleeps in which room of a HOTEL item, [{adults, childrenAges}] as the hotel split it at the hold; null elsewhere and on old rows. */
        JsonNode roomGuests,
        /** DECISIONS-3112 8.2/8.4: TOUR items only, read live from the departure (minimum, sold places, state, decision day). */
        TourDepartureFacts tourDeparture,
        /** TOUR-TRUST-CONTRACT 1 and 3 (V48): TOUR items only, what the buyer was shown at the sale (insurance, price lines,
         * single rooms, hotel, meals); null on old rows and other verticals. */
        JsonNode tourSale,
        /** COMPANY-CANCEL-HELP-CONTRACT (D139, V53): CUSTOMER | SELLER | WAYLO, the seller's text, the time; null while active and on old rows. */
        String cancelledBy,
        String cancelReason,
        Instant cancelledAt
) {
    /** Before the tour sale facts (V48) and the cancel facts (V53). */
    public OrderItemResponse(UUID id, UUID orderId, OrderItemVertical vertical, UUID supplierOrganizationId, UUID productRef,
                             UUID fulfillmentRef, String description, BigDecimal unitAmount, int quantity, BigDecimal subtotal,
                             String currency, Instant createdAt, LocalDateTime pickupAt, LocalDateTime returnAt,
                             FlightItemDetails flight, BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy,
                             BigDecimal netAmount, BigDecimal taxAmount, String promoCode, String cancellationPolicy,
                             Integer cancelFreeHoursBefore, String cancelOutcome, BigDecimal refundAmount,
                             Instant freeCancellationUntil, Integer adults, Integer childrenCount, String guestFirstName,
                             String guestLastName, JsonNode taxLines, String openTicketCode, BigDecimal serviceFeeAmount,
                             Integer loyaltyPoints, boolean international, String taxNote, String ticketingStatus,
                             String ticketingMessage, boolean testMode, LocalDate checkIn, LocalDate checkOut, UUID hotelId,
                             UUID pickupBranchId, UUID returnBranchId, UUID tourId, String agencyName, String tursabNumber,
                             JsonNode tourTravellers, String tourMeetingPoint, JsonNode roomGuests,
                             TourDepartureFacts tourDeparture) {
        this(id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
                subtotal, currency, createdAt, pickupAt, returnAt, flight, grossAmount, discountAmount, discountFundedBy,
                netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, cancelOutcome, refundAmount,
                freeCancellationUntil, adults, childrenCount, guestFirstName, guestLastName, taxLines, openTicketCode,
                serviceFeeAmount, loyaltyPoints, international, taxNote, ticketingStatus, ticketingMessage, testMode, checkIn,
                checkOut, hotelId, pickupBranchId, returnBranchId, tourId, agencyName, tursabNumber, tourTravellers,
                tourMeetingPoint, roomGuests, tourDeparture, null, null, null, null);
    }

    /** Before the live tour departure facts. */
    public OrderItemResponse(UUID id, UUID orderId, OrderItemVertical vertical, UUID supplierOrganizationId, UUID productRef,
                             UUID fulfillmentRef, String description, BigDecimal unitAmount, int quantity, BigDecimal subtotal,
                             String currency, Instant createdAt, LocalDateTime pickupAt, LocalDateTime returnAt,
                             FlightItemDetails flight, BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy,
                             BigDecimal netAmount, BigDecimal taxAmount, String promoCode, String cancellationPolicy,
                             Integer cancelFreeHoursBefore, String cancelOutcome, BigDecimal refundAmount,
                             Instant freeCancellationUntil, Integer adults, Integer childrenCount, String guestFirstName,
                             String guestLastName, JsonNode taxLines, String openTicketCode, BigDecimal serviceFeeAmount,
                             Integer loyaltyPoints, boolean international, String taxNote, String ticketingStatus,
                             String ticketingMessage, boolean testMode, LocalDate checkIn, LocalDate checkOut, UUID hotelId,
                             UUID pickupBranchId, UUID returnBranchId, UUID tourId, String agencyName, String tursabNumber,
                             JsonNode tourTravellers, String tourMeetingPoint, JsonNode roomGuests) {
        this(id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
                subtotal, currency, createdAt, pickupAt, returnAt, flight, grossAmount, discountAmount, discountFundedBy,
                netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, cancelOutcome, refundAmount,
                freeCancellationUntil, adults, childrenCount, guestFirstName, guestLastName, taxLines, openTicketCode,
                serviceFeeAmount, loyaltyPoints, international, taxNote, ticketingStatus, ticketingMessage, testMode,
                checkIn, checkOut, hotelId, pickupBranchId, returnBranchId, tourId, agencyName, tursabNumber,
                tourTravellers, tourMeetingPoint, roomGuests, null);
    }

    /** Before the tour travellers and meeting point (V40). */
    public OrderItemResponse(UUID id, UUID orderId, OrderItemVertical vertical, UUID supplierOrganizationId, UUID productRef,
                             UUID fulfillmentRef, String description, BigDecimal unitAmount, int quantity, BigDecimal subtotal,
                             String currency, Instant createdAt, LocalDateTime pickupAt, LocalDateTime returnAt,
                             FlightItemDetails flight, BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy,
                             BigDecimal netAmount, BigDecimal taxAmount, String promoCode, String cancellationPolicy,
                             Integer cancelFreeHoursBefore, String cancelOutcome, BigDecimal refundAmount,
                             Instant freeCancellationUntil, Integer adults, Integer childrenCount, String guestFirstName,
                             String guestLastName, JsonNode taxLines, String openTicketCode, BigDecimal serviceFeeAmount,
                             Integer loyaltyPoints, boolean international, String taxNote, String ticketingStatus,
                             String ticketingMessage, boolean testMode, LocalDate checkIn, LocalDate checkOut, UUID hotelId,
                             UUID pickupBranchId, UUID returnBranchId, UUID tourId, String agencyName, String tursabNumber) {
        this(id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
                subtotal, currency, createdAt, pickupAt, returnAt, flight, grossAmount, discountAmount, discountFundedBy,
                netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, cancelOutcome, refundAmount,
                freeCancellationUntil, adults, childrenCount, guestFirstName, guestLastName, taxLines, openTicketCode,
                serviceFeeAmount, loyaltyPoints, international, taxNote, ticketingStatus, ticketingMessage, testMode,
                checkIn, checkOut, hotelId, pickupBranchId, returnBranchId, tourId, agencyName, tursabNumber, null, null, null);
    }

    public OrderItemResponse(UUID id, UUID orderId, OrderItemVertical vertical, UUID supplierOrganizationId, UUID productRef,
                             UUID fulfillmentRef, String description, BigDecimal unitAmount, int quantity, BigDecimal subtotal,
                             String currency, Instant createdAt, LocalDateTime pickupAt, LocalDateTime returnAt,
                             FlightItemDetails flight, BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy,
                             BigDecimal netAmount, BigDecimal taxAmount, String promoCode, String cancellationPolicy,
                             Integer cancelFreeHoursBefore, String cancelOutcome, BigDecimal refundAmount,
                             Instant freeCancellationUntil, Integer adults, Integer childrenCount, String guestFirstName,
                             String guestLastName, JsonNode taxLines, String openTicketCode, BigDecimal serviceFeeAmount,
                             Integer loyaltyPoints, boolean international, String taxNote, String ticketingStatus,
                             String ticketingMessage, boolean testMode, LocalDate checkIn, LocalDate checkOut, UUID hotelId,
                             UUID pickupBranchId, UUID returnBranchId) {
        this(id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
                subtotal, currency, createdAt, pickupAt, returnAt, flight, grossAmount, discountAmount, discountFundedBy,
                netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, cancelOutcome, refundAmount,
                freeCancellationUntil, adults, childrenCount, guestFirstName, guestLastName, taxLines, openTicketCode,
                serviceFeeAmount, loyaltyPoints, international, taxNote, ticketingStatus, ticketingMessage, testMode,
                checkIn, checkOut, hotelId, pickupBranchId, returnBranchId, null, null, null, null, null, null);
    }
    public OrderItemResponse(UUID id, UUID orderId, OrderItemVertical vertical, UUID supplierOrganizationId, UUID productRef,
                             UUID fulfillmentRef, String description, BigDecimal unitAmount, int quantity, BigDecimal subtotal,
                             String currency, Instant createdAt, LocalDateTime pickupAt, LocalDateTime returnAt,
                             FlightItemDetails flight, BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy,
                             BigDecimal netAmount, BigDecimal taxAmount, String promoCode, String cancellationPolicy,
                             Integer cancelFreeHoursBefore, String cancelOutcome, BigDecimal refundAmount,
                             Instant freeCancellationUntil, Integer adults, Integer childrenCount, String guestFirstName,
                             String guestLastName, JsonNode taxLines, String openTicketCode, BigDecimal serviceFeeAmount,
                             Integer loyaltyPoints, boolean international, String taxNote, String ticketingStatus,
                             String ticketingMessage, boolean testMode) {
        this(id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
                subtotal, currency, createdAt, pickupAt, returnAt, flight, grossAmount, discountAmount, discountFundedBy,
                netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, cancelOutcome, refundAmount,
                freeCancellationUntil, adults, childrenCount, guestFirstName, guestLastName, taxLines, openTicketCode,
                serviceFeeAmount, loyaltyPoints, international, taxNote, ticketingStatus, ticketingMessage, testMode,
                null, null, null, null, null, null, null, null, null, null, null);
    }

    public OrderItemResponse(UUID id, UUID orderId, OrderItemVertical vertical, UUID supplierOrganizationId, UUID productRef,
                             UUID fulfillmentRef, String description, BigDecimal unitAmount, int quantity, BigDecimal subtotal,
                             String currency, Instant createdAt, LocalDateTime pickupAt, LocalDateTime returnAt,
                             FlightItemDetails flight, BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy,
                             BigDecimal netAmount, BigDecimal taxAmount, String promoCode, String cancellationPolicy,
                             Integer cancelFreeHoursBefore, String cancelOutcome, BigDecimal refundAmount,
                             Instant freeCancellationUntil, Integer adults, Integer childrenCount, String guestFirstName,
                             String guestLastName, JsonNode taxLines, String openTicketCode, BigDecimal serviceFeeAmount,
                             Integer loyaltyPoints, boolean international, String taxNote, String ticketingStatus,
                             String ticketingMessage) {
        this(id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
                subtotal, currency, createdAt, pickupAt, returnAt, flight, grossAmount, discountAmount, discountFundedBy,
                netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, cancelOutcome, refundAmount,
                freeCancellationUntil, adults, childrenCount, guestFirstName, guestLastName, taxLines, openTicketCode,
                serviceFeeAmount, loyaltyPoints, international, taxNote, ticketingStatus, ticketingMessage, false);
    }

    public OrderItemResponse(UUID id, UUID orderId, OrderItemVertical vertical, UUID supplierOrganizationId, UUID productRef,
                             UUID fulfillmentRef, String description, BigDecimal unitAmount, int quantity, BigDecimal subtotal,
                             String currency, Instant createdAt, LocalDateTime pickupAt, LocalDateTime returnAt,
                             FlightItemDetails flight, BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy,
                             BigDecimal netAmount, BigDecimal taxAmount, String promoCode, String cancellationPolicy,
                             Integer cancelFreeHoursBefore, String cancelOutcome, BigDecimal refundAmount,
                             Instant freeCancellationUntil, Integer adults, Integer childrenCount, String guestFirstName,
                             String guestLastName, JsonNode taxLines, String openTicketCode, BigDecimal serviceFeeAmount,
                             Integer loyaltyPoints, boolean international, String taxNote) {
        this(id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
                subtotal, currency, createdAt, pickupAt, returnAt, flight, grossAmount, discountAmount, discountFundedBy,
                netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, cancelOutcome, refundAmount,
                freeCancellationUntil, adults, childrenCount, guestFirstName, guestLastName, taxLines, openTicketCode,
                serviceFeeAmount, loyaltyPoints, international, taxNote, null, null);
    }

    public OrderItemResponse(UUID id, UUID orderId, OrderItemVertical vertical, UUID supplierOrganizationId, UUID productRef,
                             UUID fulfillmentRef, String description, BigDecimal unitAmount, int quantity, BigDecimal subtotal,
                             String currency, Instant createdAt, LocalDateTime pickupAt, LocalDateTime returnAt,
                             FlightItemDetails flight, BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy,
                             BigDecimal netAmount, BigDecimal taxAmount, String promoCode, String cancellationPolicy,
                             Integer cancelFreeHoursBefore, String cancelOutcome, BigDecimal refundAmount,
                             Instant freeCancellationUntil, Integer adults, Integer childrenCount, String guestFirstName,
                             String guestLastName, JsonNode taxLines, String openTicketCode, BigDecimal serviceFeeAmount,
                             Integer loyaltyPoints) {
        this(id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
                subtotal, currency, createdAt, pickupAt, returnAt, flight, grossAmount, discountAmount, discountFundedBy,
                netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, cancelOutcome, refundAmount,
                freeCancellationUntil, adults, childrenCount, guestFirstName, guestLastName, taxLines, openTicketCode,
                serviceFeeAmount, loyaltyPoints, false, null);
    }

    public OrderItemResponse(UUID id, UUID orderId, OrderItemVertical vertical, UUID supplierOrganizationId, UUID productRef,
                             UUID fulfillmentRef, String description, BigDecimal unitAmount, int quantity, BigDecimal subtotal,
                             String currency, Instant createdAt, LocalDateTime pickupAt, LocalDateTime returnAt,
                             FlightItemDetails flight, BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy,
                             BigDecimal netAmount, BigDecimal taxAmount, String promoCode, String cancellationPolicy,
                             Integer cancelFreeHoursBefore, String cancelOutcome, BigDecimal refundAmount,
                             Instant freeCancellationUntil, Integer adults, Integer childrenCount, String guestFirstName,
                             String guestLastName, JsonNode taxLines, String openTicketCode, BigDecimal serviceFeeAmount) {
        this(id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
                subtotal, currency, createdAt, pickupAt, returnAt, flight, grossAmount, discountAmount, discountFundedBy,
                netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, cancelOutcome, refundAmount,
                freeCancellationUntil, adults, childrenCount, guestFirstName, guestLastName, taxLines, openTicketCode,
                serviceFeeAmount, null);
    }

    public OrderItemResponse(UUID id, UUID orderId, OrderItemVertical vertical, UUID supplierOrganizationId, UUID productRef,
                             UUID fulfillmentRef, String description, BigDecimal unitAmount, int quantity, BigDecimal subtotal,
                             String currency, Instant createdAt, LocalDateTime pickupAt, LocalDateTime returnAt,
                             FlightItemDetails flight, BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy,
                             BigDecimal netAmount, BigDecimal taxAmount, String promoCode, String cancellationPolicy,
                             Integer cancelFreeHoursBefore, String cancelOutcome, BigDecimal refundAmount,
                             Instant freeCancellationUntil, Integer adults, Integer childrenCount, String guestFirstName,
                             String guestLastName, JsonNode taxLines, String openTicketCode) {
        this(id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
                subtotal, currency, createdAt, pickupAt, returnAt, flight, grossAmount, discountAmount, discountFundedBy,
                netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, cancelOutcome, refundAmount,
                freeCancellationUntil, adults, childrenCount, guestFirstName, guestLastName, taxLines, openTicketCode, null);
    }

    public OrderItemResponse(UUID id, UUID orderId, OrderItemVertical vertical, UUID supplierOrganizationId, UUID productRef,
                             UUID fulfillmentRef, String description, BigDecimal unitAmount, int quantity, BigDecimal subtotal,
                             String currency, Instant createdAt, LocalDateTime pickupAt, LocalDateTime returnAt,
                             FlightItemDetails flight, BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy,
                             BigDecimal netAmount, BigDecimal taxAmount, String promoCode, String cancellationPolicy,
                             Integer cancelFreeHoursBefore, String cancelOutcome, BigDecimal refundAmount,
                             Instant freeCancellationUntil, Integer adults, Integer childrenCount, String guestFirstName,
                             String guestLastName, JsonNode taxLines) {
        this(id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
                subtotal, currency, createdAt, pickupAt, returnAt, flight, grossAmount, discountAmount, discountFundedBy,
                netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, cancelOutcome, refundAmount,
                freeCancellationUntil, adults, childrenCount, guestFirstName, guestLastName, taxLines, null);
    }

    public OrderItemResponse(UUID id, UUID orderId, OrderItemVertical vertical, UUID supplierOrganizationId, UUID productRef,
                             UUID fulfillmentRef, String description, BigDecimal unitAmount, int quantity, BigDecimal subtotal,
                             String currency, Instant createdAt, LocalDateTime pickupAt, LocalDateTime returnAt,
                             FlightItemDetails flight, BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy,
                             BigDecimal netAmount, BigDecimal taxAmount, String promoCode, String cancellationPolicy,
                             Integer cancelFreeHoursBefore, String cancelOutcome, BigDecimal refundAmount,
                             Instant freeCancellationUntil, Integer adults, Integer childrenCount, String guestFirstName,
                             String guestLastName) {
        this(id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
                subtotal, currency, createdAt, pickupAt, returnAt, flight, grossAmount, discountAmount, discountFundedBy,
                netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, cancelOutcome, refundAmount,
                freeCancellationUntil, adults, childrenCount, guestFirstName, guestLastName, null, null);
    }
}
