package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.AuthOrganizationClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.domain.ProcessedEvent;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.CuratedPackageReviewedEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * D118 review mails (CURATED-PACKAGES-CONTRACT.md section 9): one mail per admin decision on a PARTNER package to the
 * organization's owners and managers (the same contacts lookup as the support case mails). Own Kafka group and own
 * processed_events group, idempotent on eventId. The service HTML-escapes the plain-text body when it builds the mail,
 * so the admin's reason is escaped exactly once.
 */
@Component
public class CuratedPackageEventListener {

    static final String GROUP = "notification-service-package-review";
    static final String PUBLISHED_SUBJECT = "Paketiniz yayında: ";
    static final String REJECTED_SUBJECT = "Paketiniz onaylanmadı: ";
    static final String TAKEN_DOWN_SUBJECT = "Paketiniz yayından kaldırıldı: ";
    static final String LINK_TEXT = "Paketi görüntüle";

    private static final Logger log = LoggerFactory.getLogger(CuratedPackageEventListener.class);

    private final ProcessedEventRepository processedEventRepository;
    private final AuthOrganizationClient authOrganizationClient;
    private final NotificationService notificationService;
    private final String appBaseUrl;
    private final Duration maxAge;

    public CuratedPackageEventListener(ProcessedEventRepository processedEventRepository,
                                       AuthOrganizationClient authOrganizationClient,
                                       NotificationService notificationService,
                                       @Value("${waylo.mail.app-base-url:http://localhost:3000}") String appBaseUrl,
                                       @Value("${waylo.mail.partner-event-max-age:PT24H}") Duration maxAge) {
        this.processedEventRepository = processedEventRepository;
        this.authOrganizationClient = authOrganizationClient;
        this.notificationService = notificationService;
        this.appBaseUrl = appBaseUrl;
        this.maxAge = maxAge;
    }

    @KafkaListener(topics = "curated-package-events", groupId = GROUP, containerFactory = "kafkaListenerContainerFactory")
    public void handle(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        try {
            if (record.value() instanceof CuratedPackageReviewedEvent e && e.getOrganizationId() != null
                    && e.getPackageId() != null && subject(e) != null
                    && !processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) {
                if (tooOld(record)) {
                    log.info("Skipping old package review event (replay safety): eventId={}", e.getEventId());
                } else {
                    send(e);
                }
                processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
            }
        } catch (RuntimeException ex) {
            log.error("Paket inceleme eventi islenirken hata: {}", ex.getMessage(), ex);
            throw ex;
        }
        ack.acknowledge();
    }

    /** Replay safety like the other partner mails: the producer record timestamp is the age source. */
    private boolean tooOld(ConsumerRecord<String, Object> record) {
        long ts = record.timestamp();
        return ts <= 0 || Instant.ofEpochMilli(ts).isBefore(Instant.now().minus(maxAge));
    }

    /** Fails soft: a lookup failure or no contact means log and skip, never fail the event. */
    private void send(CuratedPackageReviewedEvent e) {
        List<String> emails;
        try {
            AuthOrganizationClient.OrganizationContacts c = authOrganizationClient.contactsWithManagers(e.getOrganizationId(), true);
            emails = c == null || c.emails() == null ? List.of() : c.emails();
        } catch (Exception ex) {
            log.warn("Package review contacts lookup failed for organizationId={}: {}, skipping notification",
                    e.getOrganizationId(), ex.getMessage());
            return;
        }
        if (emails.isEmpty()) {
            log.warn("No contact e-mail for organizationId={}, skipping package review notification", e.getOrganizationId());
            return;
        }
        String subject = subject(e);
        String body = body(e, appBaseUrl);
        for (String to : emails) {
            if (to == null || to.isBlank()) continue;
            // notifications.customer_id is NOT NULL: the organization id stands in for the recipient
            notificationService.send(new NotificationRequest(e.getOrganizationId(), (UUID) null, NotificationType.EMAIL, to, subject, body));
        }
    }

    /** Null for an unknown decision (the event is ignored). */
    static String subject(CuratedPackageReviewedEvent e) {
        String title = e.getTitle() == null ? "" : e.getTitle().trim();
        if (e.getDecision() == null) return null;
        return switch (e.getDecision()) {
            case "PUBLISHED" -> PUBLISHED_SUBJECT + title;
            case "REJECTED" -> REJECTED_SUBJECT + title;
            case "TAKEN_DOWN" -> TAKEN_DOWN_SUBJECT + title;
            default -> null;
        };
    }

    static String body(CuratedPackageReviewedEvent e, String appBaseUrl) {
        String title = e.getTitle() == null ? "" : e.getTitle().trim();
        String text = switch (e.getDecision()) {
            case "PUBLISHED" -> "“" + title + "” paketiniz Waylo ekibi tarafından onaylandı ve müşterilere açıldı. "
                    + "Paketlerinizi işletme panelindeki Paketlerim sayfasından yönetebilirsiniz.";
            case "REJECTED" -> "“" + title + "” paketiniz yayına alınmadı. Gerekçe: " + reason(e.getReason())
                    + " Paketi düzenleyip yeniden incelemeye gönderebilirsiniz.";
            default -> "“" + title + "” paketiniz Waylo ekibi tarafından yayından kaldırıldı. Gerekçe: " + reason(e.getReason())
                    + " Paketi düzenleyip yeniden incelemeye gönderebilirsiniz.";
        };
        return text + "\n" + LINK_TEXT + ": " + base(appBaseUrl) + "/partner/packages/" + e.getPackageId();
    }

    /** The admin's text with a final period only when it does not already end with . ! or ?. */
    static String reason(String reason) {
        String r = reason == null ? "" : reason.trim();
        if (r.isEmpty()) return "belirtilmedi.";
        char last = r.charAt(r.length() - 1);
        return last == '.' || last == '!' || last == '?' ? r : r + ".";
    }

    private static String base(String appBaseUrl) {
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        return base;
    }
}
