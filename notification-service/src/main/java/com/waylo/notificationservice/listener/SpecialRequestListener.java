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
    private final com.waylo.notificationservice.client.AuthOrganizationClient authOrganizationClient;
    private final NotificationService notificationService;
    private final String appBaseUrl;
    private final Duration maxAge;
    private final com.waylo.notificationservice.service.RecipientLanguage languages;

    public SpecialRequestListener(ProcessedEventRepository processedEventRepository, CrmServiceClient crmServiceClient,
                                  com.waylo.notificationservice.client.AuthOrganizationClient authOrganizationClient,
                                  NotificationService notificationService,
                                  @Value("${waylo.mail.app-base-url:http://localhost:3000}") String appBaseUrl,
                                  @Value("${waylo.mail.partner-event-max-age:PT24H}") Duration maxAge,
                                  com.waylo.notificationservice.service.RecipientLanguage languages) {
        this.processedEventRepository = processedEventRepository;
        this.crmServiceClient = crmServiceClient;
        this.authOrganizationClient = authOrganizationClient;
        this.notificationService = notificationService;
        this.appBaseUrl = appBaseUrl;
        this.maxAge = maxAge;
        this.languages = languages;
    }

    @KafkaListener(topics = "partner-events", groupId = GROUP, containerFactory = "kafkaListenerContainerFactory")
    public void handle(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        try {
            if (record.value() instanceof SpecialRequestEvent e && e.getEventId() != null
                    && "GUEST_NAMES_CHANGED".equals(e.getEventType()) && e.getOrganizationId() != null
                    && !processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) {
                long ts = record.timestamp();
                if (ts <= 0 || Instant.ofEpochMilli(ts).isBefore(Instant.now().minus(maxAge))) {
                    log.info("Skipping old guest name change: eventId={}", e.getEventId());
                } else {
                    String[] text = hotelText(e, appBaseUrl);
                    sendToOwners(e.getOrganizationId(), e.getOrderId(), text);
                }
                processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
            } else if (record.value() instanceof SpecialRequestEvent e && e.getEventId() != null && e.getUserId() != null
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

    /** Company mail (Turkish, section 4.1): the stay, names before and after, and the link to the orders page. */
    static String[] hotelText(SpecialRequestEvent e, String appBaseUrl) {
        StringBuilder body = new StringBuilder("Müşteri bir rezervasyonun misafir adlarını değiştirdi.\n");
        if (e.getSubjectName() != null && !e.getSubjectName().isBlank()) body.append(e.getSubjectName().trim());
        if (e.getStartsAt() != null && !e.getStartsAt().isBlank()) body.append(" (giriş ").append(OrderEventListener.when(e.getStartsAt())).append(")");
        body.append("\n");
        if (e.getOrderId() != null) body.append("Sipariş no: ").append(e.getOrderId()).append("\n");
        body.append("Eski: ").append(e.getOldNames() == null ? "-" : e.getOldNames()).append("\n");
        body.append("Yeni: ").append(e.getNewNames() == null ? "-" : e.getNewNames()).append("\n");
        String base = appBaseUrl == null ? "" : appBaseUrl.trim().replaceAll("/+$", "");
        body.append("Detaylar için: ").append(base).append("/partner/orders");
        return new String[] {"Misafir adı değişti", body.toString()};
    }

    private void sendToOwners(UUID organizationId, UUID orderId, String[] text) {
        java.util.List<String> emails;
        try {
            var c = authOrganizationClient.contacts(organizationId);
            emails = c == null || c.emails() == null ? java.util.List.of() : c.emails();
        } catch (Exception ex) {
            log.warn("Partner contacts lookup failed for organizationId={}: {}, skipping notification", organizationId, ex.getMessage());
            return;
        }
        for (String to : emails) {
            if (to == null || to.isBlank()) continue;
            notificationService.send(new NotificationRequest(organizationId, orderId, NotificationType.EMAIL, to, text[0], text[1]));
        }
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
        if (!accepted) body.append(declinedNextSteps(e, java.time.Instant.now(), t));
        body.append(t.t("Ayrıntıları görün: {link}", "link", base + "/orders"));
        return new String[] {subject, body.toString()};
    }

    /**
     * z7 (COMPANY-CANCEL-HELP-CONTRACT): after a declined request of an active item, what he can do now: the free cancellation
     * time with the paid amount going back (only while it runs), and the search for another one. Empty without the facts.
     */
    static String declinedNextSteps(SpecialRequestEvent e, java.time.Instant now, MailText t) {
        if (e.getVertical() == null) return "";
        StringBuilder sb = new StringBuilder("\n").append(t.t("Şimdi ne yapabilirsiniz?")).append("\n");
        if (e.getFreeCancelUntil() != null && e.getFreeCancelUntil().isAfter(now) && e.getPaidAmount() != null) {
            java.time.ZonedDateTime z = e.getFreeCancelUntil().atZone(java.time.ZoneId.of("Europe/Istanbul"));
            String amount = t.lira(e.getPaidAmount(), e.getCurrency());
            // z5: a deadline at 00:00 is the end of the day before, as everywhere ("26.01.2027 gün sonuna kadar")
            sb.append("- ").append(z.getHour() == 0 && z.getMinute() == 0
                    ? t.t("{date} gün sonuna kadar ücretsiz iptal edebilirsiniz. İade: {amount}, kartınıza.", "date", t.date().format(z.minusDays(1)), "amount", amount)
                    : t.t("{until} tarihine kadar ücretsiz iptal edebilirsiniz. İade: {amount}, kartınıza.", "until", t.dateTime().format(z), "amount", amount)).append("\n");
        }
        String next = switch (e.getVertical()) {
            case "HOTEL" -> t.t("Aynı şehirde, aynı tarihlerde başka otel bulabilirsiniz.");
            case "CAR" -> t.t("Aynı şehirde, aynı tarihlerde başka araç bulabilirsiniz.");
            case "BUS" -> t.t("Aynı güzergâhta başka sefer bulabilirsiniz.");
            case "TOUR" -> t.t("Aynı şehirde başka tur bulabilirsiniz.");
            default -> null;
        };
        if (next != null) sb.append("- ").append(next).append("\n");
        return sb.toString();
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
