package com.waylo.notificationservice.event;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** price-alert-events (crm-service outbox, token priceAlertEvent): PRICE_DROPPED. */
@JsonIgnoreProperties(ignoreUnknown = true)
public class PriceAlertEvent extends BaseEvent {
    private UUID customerId;
    private UUID alertId;
    private String vertical;
    private String origin;
    private String destination;
    private LocalDate travelDate;
    private int adults;
    private BigDecimal oldPrice;
    private BigDecimal newPrice;
    private String currency;

    public PriceAlertEvent() { super(); }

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
