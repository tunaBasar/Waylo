package com.waylo.crmservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/** A customer's favourite hotel. The hotel id is not validated against hotel-service. */
@Entity
@Table(name = "customer_favourite_hotels")
@IdClass(FavouriteHotel.Key.class)
public class FavouriteHotel {

    public static class Key implements Serializable {
        private UUID customerId;
        private UUID hotelId;

        public Key() {}

        public Key(UUID customerId, UUID hotelId) {
            this.customerId = customerId;
            this.hotelId = hotelId;
        }

        @Override
        public boolean equals(Object o) {
            return o instanceof Key k && Objects.equals(customerId, k.customerId) && Objects.equals(hotelId, k.hotelId);
        }

        @Override
        public int hashCode() { return Objects.hash(customerId, hotelId); }
    }

    @Id
    @Column(name = "customer_id", nullable = false, updatable = false)
    private UUID customerId;

    @Id
    @Column(name = "hotel_id", nullable = false, updatable = false)
    private UUID hotelId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public FavouriteHotel() {}

    public FavouriteHotel(UUID customerId, UUID hotelId, Instant createdAt) {
        this.customerId = customerId;
        this.hotelId = hotelId;
        this.createdAt = createdAt;
    }

    public UUID getCustomerId() { return customerId; }
    public UUID getHotelId() { return hotelId; }
    public Instant getCreatedAt() { return createdAt; }
}
