package com.waylo.crmservice.domain;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/** D134: a photo the company sends with its answer in a dispute case. Stored in the database (small images only). */
@Entity
@Table(name = "support_message_photos")
public class SupportMessagePhoto {
    @Id
    private UUID id;
    @Column(name = "case_id", nullable = false, updatable = false)
    private UUID caseId;
    /** Null until the message it belongs to is sent (set by SupportMessagePhotoRepository.attach). */
    @Column(name = "message_id")
    private UUID messageId;
    @Column(name = "uploaded_by", nullable = false, updatable = false)
    private UUID uploadedBy;
    @Column(name = "file_name", nullable = false, length = 200, updatable = false)
    private String fileName;
    @Column(name = "content_type", nullable = false, length = 50, updatable = false)
    private String contentType;
    @Column(name = "size_bytes", nullable = false, updatable = false)
    private long sizeBytes;
    /** Read only when the file itself is downloaded; case views use SupportMessagePhotoRepository.PhotoRef. */
    @Column(nullable = false, updatable = false, columnDefinition = "bytea")
    private byte[] data;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected SupportMessagePhoto() {}

    public SupportMessagePhoto(UUID caseId, UUID uploadedBy, String fileName, String contentType, byte[] data, Instant now) {
        this.id = UUID.randomUUID();
        this.caseId = caseId;
        this.uploadedBy = uploadedBy;
        this.fileName = fileName;
        this.contentType = contentType;
        this.sizeBytes = data.length;
        this.data = data;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getCaseId() { return caseId; }
    public UUID getMessageId() { return messageId; }
    public UUID getUploadedBy() { return uploadedBy; }
    public String getFileName() { return fileName; }
    public String getContentType() { return contentType; }
    public long getSizeBytes() { return sizeBytes; }
    public byte[] getData() { return data; }
}
