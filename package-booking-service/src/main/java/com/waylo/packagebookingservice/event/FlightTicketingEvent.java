package com.waylo.packagebookingservice.event;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * fox 08.12: late outcome of a DUFFEL ticket (the first try ended TICKETING_UNKNOWN). FLIGHT_TICKETED carries the PNR,
 * e-tickets and flown segments for the "Biletiniz kesildi" mail; FLIGHT_TICKETING_FAILED carries the Turkish reason and
 * the refund (fare plus service fee) for "Biletiniz kesilemedi". Kafka token "flightTicketing" (order-events).
 */
public class FlightTicketingEvent extends BaseEvent {

    public static final String TICKETED = "FLIGHT_TICKETED";
    public static final String FAILED = "FLIGHT_TICKETING_FAILED";

    /** One flown leg as shown in the mail; times are ISO instants. */
    public record Segment(String flightNumber, String carrierName, String departureAirport, String arrivalAirport,
                          String departureTime, String arrivalTime) {}

    private UUID orderId;
    private UUID orderItemId;
    private UUID customerId;
    private String currency;
    private String pnr;
    private List<String> ticketNumbers;
    private List<Segment> flightSegments;
    private String airline;
    private boolean testMode;
    private String cancelReason;
    private BigDecimal refundAmount;
    /** FLIGHT_TICKETED with a refused Duffel seat (SEAT-MAP-CONTRACT.md 6.3): the seat amount refunded to the card. */
    private BigDecimal seatRefundAmount;

    public FlightTicketingEvent() { super(TICKETED, "package-booking-service"); }

    public FlightTicketingEvent(String type) { super(type, "package-booking-service"); }

    public UUID getOrderId() { return orderId; }
    public void setOrderId(UUID v) { this.orderId = v; }
    public UUID getOrderItemId() { return orderItemId; }
    public void setOrderItemId(UUID v) { this.orderItemId = v; }
    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID v) { this.customerId = v; }
    public String getCurrency() { return currency; }
    public void setCurrency(String v) { this.currency = v; }
    public String getPnr() { return pnr; }
    public void setPnr(String v) { this.pnr = v; }
    public List<String> getTicketNumbers() { return ticketNumbers; }
    public void setTicketNumbers(List<String> v) { this.ticketNumbers = v; }
    public List<Segment> getFlightSegments() { return flightSegments; }
    public void setFlightSegments(List<Segment> v) { this.flightSegments = v; }
    public String getAirline() { return airline; }
    public void setAirline(String v) { this.airline = v; }
    public boolean isTestMode() { return testMode; }
    public void setTestMode(boolean v) { this.testMode = v; }
    public String getCancelReason() { return cancelReason; }
    public void setCancelReason(String v) { this.cancelReason = v; }
    public BigDecimal getRefundAmount() { return refundAmount; }
    public void setRefundAmount(BigDecimal v) { this.refundAmount = v; }
    public BigDecimal getSeatRefundAmount() { return seatRefundAmount; }
    public void setSeatRefundAmount(BigDecimal v) { this.seatRefundAmount = v; }
}
