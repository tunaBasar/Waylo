package com.waylo.authservice.domain;

import jakarta.persistence.*;

import java.time.LocalDateTime;
import java.util.UUID;

/** A linked external sign-in identity (GOOGLE-SIGNIN-CONTRACT.md 1.2). The subject is unique per provider. */
@Entity
@Table(name = "user_identities")
public class UserIdentity {

    public static final String GOOGLE = "GOOGLE";

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(nullable = false, length = 30)
    private String provider;

    @Column(nullable = false)
    private String subject;

    @Column(name = "email_at_link", nullable = false)
    private String emailAtLink;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    protected UserIdentity() {
    }

    public UserIdentity(UUID userId, String provider, String subject, String emailAtLink) {
        this.id = UUID.randomUUID();
        this.userId = userId;
        this.provider = provider;
        this.subject = subject;
        this.emailAtLink = emailAtLink;
        this.createdAt = LocalDateTime.now();
    }

    public UUID getId() { return id; }
    public UUID getUserId() { return userId; }
    public String getProvider() { return provider; }
    public String getSubject() { return subject; }
    public String getEmailAtLink() { return emailAtLink; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
