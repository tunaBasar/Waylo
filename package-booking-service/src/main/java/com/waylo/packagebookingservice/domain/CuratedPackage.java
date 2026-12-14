package com.waylo.packagebookingservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** D118 (CURATED-PACKAGES-CONTRACT.md 1): a ready-made holiday. Stores no prices, only the chosen parts and snapshots. */
@Entity
@Table(name = "curated_packages")
public class CuratedPackage {

    public enum OwnerType { WAYLO, PARTNER }

    public enum Status { DRAFT, PENDING_REVIEW, PUBLISHED, REJECTED, ARCHIVED }

    public enum TransportMode { FLIGHT, BUS, NONE }

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(name = "owner_type", nullable = false, length = 10, updatable = false)
    private OwnerType ownerType;

    @Column(name = "organization_id", updatable = false)
    private UUID organizationId;

    @Column(name = "creator_name", nullable = false, length = 120)
    private String creatorName;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private Status status;

    @Column(name = "rejection_reason", length = 500)
    private String rejectionReason;

    @Column(name = "title", nullable = false, length = 80)
    private String title;

    @Column(name = "summary", nullable = false, length = 200)
    private String summary;

    @Column(name = "description", length = 2000)
    private String description;

    @Column(name = "city", nullable = false, length = 80)
    private String city;

    @Column(name = "nights", nullable = false)
    private Short nights;

    @Column(name = "start_from")
    private LocalDate startFrom;

    @Column(name = "start_to")
    private LocalDate startTo;

    @Column(name = "hotel_id", nullable = false)
    private UUID hotelId;

    @Column(name = "hotel_name", nullable = false, length = 200)
    private String hotelName;

    @Column(name = "hotel_stars")
    private Short hotelStars;

    @Column(name = "cover_media_id")
    private UUID coverMediaId;

    @Column(name = "cover_credit", length = 300)
    private String coverCredit;

    @Column(name = "room_type_id")
    private UUID roomTypeId;

    @Column(name = "room_type_name", length = 200)
    private String roomTypeName;

    @Enumerated(EnumType.STRING)
    @Column(name = "transport_mode", nullable = false, length = 10)
    private TransportMode transportMode;

    @Column(name = "origin_city", length = 80)
    private String originCity;

    @Column(name = "car_branch_id")
    private UUID carBranchId;

    @Column(name = "car_branch_name", length = 200)
    private String carBranchName;

    @Column(name = "car_category", length = 20)
    private String carCategory;

    @Column(name = "created_by", nullable = false, updatable = false)
    private UUID createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "submitted_at")
    private Instant submittedAt;

    @Column(name = "published_at")
    private Instant publishedAt;

    @Version
    @Column(name = "version", nullable = false)
    private Long version;

    public CuratedPackage() {}

    @PrePersist
    void assignId() {
        if (id == null) id = UUID.randomUUID();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public OwnerType getOwnerType() { return ownerType; }
    public void setOwnerType(OwnerType ownerType) { this.ownerType = ownerType; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID organizationId) { this.organizationId = organizationId; }
    public String getCreatorName() { return creatorName; }
    public void setCreatorName(String creatorName) { this.creatorName = creatorName; }
    public Status getStatus() { return status; }
    public void setStatus(Status status) { this.status = status; }
    public String getRejectionReason() { return rejectionReason; }
    public void setRejectionReason(String rejectionReason) { this.rejectionReason = rejectionReason; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getCity() { return city; }
    public void setCity(String city) { this.city = city; }
    public Short getNights() { return nights; }
    public void setNights(Short nights) { this.nights = nights; }
    public LocalDate getStartFrom() { return startFrom; }
    public void setStartFrom(LocalDate startFrom) { this.startFrom = startFrom; }
    public LocalDate getStartTo() { return startTo; }
    public void setStartTo(LocalDate startTo) { this.startTo = startTo; }
    public UUID getHotelId() { return hotelId; }
    public void setHotelId(UUID hotelId) { this.hotelId = hotelId; }
    public String getHotelName() { return hotelName; }
    public void setHotelName(String hotelName) { this.hotelName = hotelName; }
    public Short getHotelStars() { return hotelStars; }
    public void setHotelStars(Short hotelStars) { this.hotelStars = hotelStars; }
    public UUID getCoverMediaId() { return coverMediaId; }
    public void setCoverMediaId(UUID coverMediaId) { this.coverMediaId = coverMediaId; }
    public String getCoverCredit() { return coverCredit; }
    public void setCoverCredit(String coverCredit) { this.coverCredit = coverCredit; }
    public UUID getRoomTypeId() { return roomTypeId; }
    public void setRoomTypeId(UUID roomTypeId) { this.roomTypeId = roomTypeId; }
    public String getRoomTypeName() { return roomTypeName; }
    public void setRoomTypeName(String roomTypeName) { this.roomTypeName = roomTypeName; }
    public TransportMode getTransportMode() { return transportMode; }
    public void setTransportMode(TransportMode transportMode) { this.transportMode = transportMode; }
    public String getOriginCity() { return originCity; }
    public void setOriginCity(String originCity) { this.originCity = originCity; }
    public UUID getCarBranchId() { return carBranchId; }
    public void setCarBranchId(UUID carBranchId) { this.carBranchId = carBranchId; }
    public String getCarBranchName() { return carBranchName; }
    public void setCarBranchName(String carBranchName) { this.carBranchName = carBranchName; }
    public String getCarCategory() { return carCategory; }
    public void setCarCategory(String carCategory) { this.carCategory = carCategory; }
    public UUID getCreatedBy() { return createdBy; }
    public void setCreatedBy(UUID createdBy) { this.createdBy = createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
    public Instant getSubmittedAt() { return submittedAt; }
    public void setSubmittedAt(Instant submittedAt) { this.submittedAt = submittedAt; }
    public Instant getPublishedAt() { return publishedAt; }
    public void setPublishedAt(Instant publishedAt) { this.publishedAt = publishedAt; }
    public Long getVersion() { return version; }
    public void setVersion(Long version) { this.version = version; }
}
