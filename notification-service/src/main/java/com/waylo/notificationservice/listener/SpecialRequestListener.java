package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.domain.ProcessedEvent;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.SpecialRequestEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import com.waylo.notificationservice.text.MailText;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * SPECIAL-REQUESTS-CONTRACT.md 3: the company's answer to a special request -> mail and app notification to the customer.
 * Own consumer group on partner-events (PartnerDecisionListener ignores this class); processed once, a record older than
 * the partner max age is skipped. Plain text: the company's note is printed as written, nothing becomes a link.
 */
@Component
public class SpecialRequestListener {

    static final String GROUP = "notification-service-special-request";

    private static final Logger log = LoggerFactory.getLogger(SpecialRequestListener.class);

    private final ProcessedEventRepository processedEventRepository;
    private final CrmServiceClient crmServiceClient;
    private final NotificationService notificationService;
    private final String appBaseUrl;
    private final Duration maxAge;
    private final com.waylo.notificationservice.service.RecipientLanguage languages;

    public SpecialRequestListener(ProcessedEventRepository processedEventRepository, CrmServiceClient crmServiceClient,
                                  NotificationService notificationService,
                                  @Value("${waylo.mail.app-base-url:http://localhost:3000}") String appBaseUrl,
                                  @Value("${waylo.mail.partner-event-max-age:PT24H}") Duration maxAge,
                                  com.waylo.notificationservice.service.RecipientLanguage languages) {
        this.processedEventRepository = processedEventRepository;
        this.crmServiceClient = crmServiceClient;
        this.notificationService = notificationService;
        this.appBaseUrl = appBaseUrl;
        this.maxAge = maxAge;
        this.languages = languages;
    }

    @KafkaListener(topics = "partner-events", groupId = GROUP, containerFactory = "kafkaListenerContainerFactory")
    public void handle(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        try {
            if (record.value() instanceof SpecialRequestEvent e && e.getEventId() != null && e.getUserId() != null
                    && "SPECIAL_REQUEST_ANSWERED".equals(e.getEventType())
                    && !processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) {
                long ts = record.timestamp();
                if (ts <= 0 || Instant.ofEpochMilli(ts).isBefore(Instant.now().minus(maxAge))) {
                    log.info("Skipping old special request answer: eventId={}", e.getEventId());
                } else {
                    MailText t = com.waylo.notificationservice.service.RecipientLanguage.of(languages, e.getUserId());
                    String[] text = text(e, appBaseUrl, t);
                    if (text != null) send(e.getUserId(), e.getOrderId(), text, t.stored());
                }
                processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
            }
        } catch (RuntimeException ex) {
            log.error("Special request event islenirken hata: {}", ex.getMessage(), ex);
            throw ex;
        }
        ack.acknowledge();
    }

    /** {subject, body}; null for an unknown decision. */
    static String[] text(SpecialRequestEvent e, String appBaseUrl, MailText t) {
        boolean accepted = "ACCEPTED".equals(e.getDecision());
        if (!accepted && !"DECLINED".equals(e.getDecision())) return null;
        String subject = accepted ? t.t("Özel isteğiniz kabul edildi") : t.t("Özel isteğinizi firma karşılayamıyor");
        StringBuilder body = new StringBuilder();
        if (e.getSubjectName() != null && !e.getSubjectName().isBlank()) body.append(e.getSubjectName().trim()).append("\n");
        body.append(accepted ? t.t("Firma özel isteğinizi kabul etti.") : t.t("Firma özel isteğinizi karşılayamayacağını bildirdi."))
                .append("\n");
        if (e.getReason() != null && !e.getReason().isBlank()) {
            body.append(t.t("Firmanın notu: {note}", "note", e.getReason().trim())).append("\n");
        }
        String base = appBaseUrl == null ? "" : appBaseUrl.trim().replaceAll("/+$", "");
        body.append(t.t("Ayrıntıları görün: {link}", "link", base + "/orders"));
        return new String[] {subject, body.toString()};
    }

    private void send(UUID userId, UUID orderId, String[] text, String language) {
        String email = null;
        try {
            CrmServiceClient.CustomerLookupResponse r = crmServiceClient.getById(userId);
            if (r != null && r.success() && r.data() != null) email = r.data().email();
        } catch (Exception ex) {
            log.warn("Customer lookup failed for userId={}: {}, mail skipped", userId, ex.getMessage());
        }
        if (email != null && !email.isBlank()) {
            notificationService.send(new NotificationRequest(userId, orderId, NotificationType.EMAIL, email, text[0], text[1], language));
        }
        notificationService.send(new NotificationRequest(userId, orderId, NotificationType.PUSH, userId.toString(),
                text[0], text[1].split("\n", 2)[0], language));
    }
}
