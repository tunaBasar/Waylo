package com.waylo.crmservice.event;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** price-alert-events, token priceAlertEvent, eventType PRICE_DROPPED (SEARCH-DISCOVERY-CONTRACT.md section 18.2). */
public class PriceAlertEvent extends BaseEvent {
    private UUID customerId;
    private UUID alertId;
    private String vertical;
    private String origin;
    private String destination;
    private LocalDate travelDate;
    private int adults;
    /** The reference price (last notified, else baseline). */
    private BigDecimal oldPrice;
    private BigDecimal newPrice;
    private String currency;
    /** D130 HOTEL only: the hotel (null = the whole city in origin), check-out, rooms, children ("5,9"), wished total. */
    private UUID hotelId;
    private LocalDate checkOut;
    private Integer rooms;
    private String childrenAges;
    private BigDecimal wishedPrice;

    public PriceAlertEvent() { super(); }

    public UUID getHotelId() { return hotelId; }
    public void setHotelId(UUID v) { this.hotelId = v; }
    public LocalDate getCheckOut() { return checkOut; }
    public void setCheckOut(LocalDate v) { this.checkOut = v; }
    public Integer getRooms() { return rooms; }
    public void setRooms(Integer v) { this.rooms = v; }
    public String getChildrenAges() { return childrenAges; }
    public void setChildrenAges(String v) { this.childrenAges = v; }
    public BigDecimal getWishedPrice() { return wishedPrice; }
    public void setWishedPrice(BigDecimal v) { this.wishedPrice = v; }

    public PriceAlertEvent(UUID customerId, UUID alertId, String vertical, String origin, String destination,
                           LocalDate travelDate, int adults, BigDecimal oldPrice, BigDecimal newPrice, String currency) {
        super("PRICE_DROPPED", "crm-service");
        this.customerId = customerId;
        this.alertId = alertId;
        this.vertical = vertical;
        this.origin = origin;
        this.destination = destination;
        this.travelDate = travelDate;
        this.adults = adults;
        this.oldPrice = oldPrice;
        this.newPrice = newPrice;
        this.currency = currency;
    }

    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID v) { this.customerId = v; }
    public UUID getAlertId() { return alertId; }
    public void setAlertId(UUID v) { this.alertId = v; }
    public String getVertical() { return vertical; }
    public void setVertical(String v) { this.vertical = v; }
    public String getOrigin() { return origin; }
    public void setOrigin(String v) { this.origin = v; }
    public String getDestination() { return destination; }
    public void setDestination(String v) { this.destination = v; }
    public LocalDate getTravelDate() { return travelDate; }
    public void setTravelDate(LocalDate v) { this.travelDate = v; }
    public int getAdults() { return adults; }
    public void setAdults(int v) { this.adults = v; }
    public BigDecimal getOldPrice() { return oldPrice; }
    public void setOldPrice(BigDecimal v) { this.oldPrice = v; }
    public BigDecimal getNewPrice() { return newPrice; }
    public void setNewPrice(BigDecimal v) { this.newPrice = v; }
    public String getCurrency() { return currency; }
    public void setCurrency(String v) { this.currency = v; }
}
