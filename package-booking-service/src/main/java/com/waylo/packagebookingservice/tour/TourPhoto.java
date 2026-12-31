package com.waylo.packagebookingservice.tour;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** DECISIONS-3112-CONTRACT 8.2: a cover photo of a tour. The public only sees APPROVED photos of a PUBLISHED tour. */
@Entity
@Table(name = "tour_photos")
public class TourPhoto {

    public enum Review { PENDING, APPROVED, REJECTED }

    @Id public UUID id;
    @Column(name = "tour_id", nullable = false, updatable = false) public UUID tourId;
    @Column(nullable = false) public short position;
    @Column(name = "storage_key", nullable = false, updatable = false) public String storageKey;
    @Column(name = "content_type", nullable = false) public String contentType;
    @Column(name = "size_bytes", nullable = false) public long sizeBytes;
    @Enumerated(EnumType.STRING) @Column(name = "review_status", nullable = false) public Review reviewStatus;
    @Column(name = "reject_reason") public String rejectReason;
    /** V42: "Fotoğraf: author · licence · source" for photos that are not the agency's own, else null. */
    @Column(name = "credit") public String credit;
    @Column(name = "created_at", nullable = false, updatable = false) public Instant createdAt;
}
