package com.waylo.carrentalservice.domain;

import jakarta.persistence.*;

import java.util.UUID;

/** A photo of a return, stored on disk like a car document. */
@Entity
@Table(name = "rental_return_photos")
public class RentalReturnPhoto extends Audited {
    @Id public UUID id;
    @Column(name = "rental_id", nullable = false) public UUID rentalId;
    @Column(name = "organization_id", nullable = false) public UUID organizationId;
    @Column(name = "file_name", nullable = false) public String fileName;
    @Column(name = "content_type", nullable = false) public String contentType;
    @Column(name = "size_bytes", nullable = false) public long sizeBytes;
    @Column(name = "storage_key", nullable = false) public String storageKey;
    @Column(name = "uploaded_by", nullable = false) public java.util.UUID uploadedBy;
    /** V16: RETURN (part of a return version) or PICKUP (taken at the handover, shown as "Teslimde"). */
    @Column(nullable = false) public String kind = KIND_RETURN;

    public static final String KIND_RETURN = "RETURN";
    public static final String KIND_PICKUP = "PICKUP";
}
