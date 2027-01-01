package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.domain.ProcessedEvent;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.SupportCaseUpdatedEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

/** RM-36: e-mails the customer when a support case is answered by the partner/admin or closed by the admin. */
@Component
public class SupportEventListener {

    static final String ANSWERED_SUBJECT = "Destek talebiniz yanıtlandı";
    static final String CLOSED_SUBJECT = "Destek talebiniz kapatıldı";
    static final String HINT = "Yanıtı görmek için Waylo hesabınızda Destek sayfasını açın.";

    private static final Logger log = LoggerFactory.getLogger(SupportEventListener.class);
    private static final String GROUP = "notification-service";

    private final ProcessedEventRepository processedEventRepository;
    private final CrmServiceClient crmServiceClient;
    private final NotificationService notificationService;
    private final String appBaseUrl;
    private final com.waylo.notificationservice.service.RecipientLanguage languages;
    /** Support block A2: first sentence of the answer (null in tests and when crm is unreachable). */
    private final com.waylo.notificationservice.client.CrmSupportClient support;

    public SupportEventListener(ProcessedEventRepository processedEventRepository,
                                CrmServiceClient crmServiceClient,
                                NotificationService notificationService,
                                @Value("${waylo.mail.app-base-url:http://localhost:3000}") String appBaseUrl,
                                com.waylo.notificationservice.service.RecipientLanguage languages,
                                com.waylo.notificationservice.client.CrmSupportClient support) {
        this.support = support;
        this.processedEventRepository = processedEventRepository;
        this.crmServiceClient = crmServiceClient;
        this.notificationService = notificationService;
        this.appBaseUrl = appBaseUrl;
        this.languages = languages;
    }

    @KafkaListener(topics = "support-events", groupId = GROUP,
            containerFactory = "kafkaListenerContainerFactory")
    public void handleSupportEvent(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        Object event = record.value();
        try {
            if (event instanceof SupportCaseUpdatedEvent e) {
                handleUpdated(e);
            } else {
                log.warn("Bilinmeyen support event tipi: {}", event == null ? "null" : event.getClass().getSimpleName());
            }
        } catch (RuntimeException ex) {
            // Propagate to the DefaultErrorHandler (retry, then <topic>.DLT). No ack here.
            log.error("Support event islenirken hata: {}", ex.getMessage(), ex);
            throw ex;
        }
        ack.acknowledge();
    }

    /** z6 (KVKK): the customer's own data request is confirmed by mail, with the legal time (not the support answer time). */
    static final String DATA_REQUEST_SUBJECT = "Kişisel veri başvurunuz alındı";
    static final String DATA_REQUEST_BODY = "KVKK madde 11 kapsamındaki başvurunuzu aldık (talep #{code}). KVKK madde 13 gereği en geç 30 gün içinde e-postayla yanıtlarız; bu süre olağan destek yanıt süresinden ayrıdır. Başvurunuzu Waylo hesabınızda Destek sayfasından izleyebilirsiniz.";

    static boolean isDataRequest(SupportCaseUpdatedEvent e) {
        return "CREATED".equals(e.getKind()) && "PERSONAL_DATA".equals(e.getTopic()) && "CUSTOMER".equals(e.getAuthorRole());
    }

    private void handleUpdated(SupportCaseUpdatedEvent e) {
        if (isDataRequest(e)) {
            if (processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) return;
            com.waylo.notificationservice.text.MailText t = com.waylo.notificationservice.service.RecipientLanguage.of(languages, e.getCustomerId());
            String code = e.getCaseId() == null ? "" : e.getCaseId().toString().substring(0, 8);
            sendCustomerEmail(e, t.t(DATA_REQUEST_SUBJECT), t.t(DATA_REQUEST_BODY, "code", code), t.stored());
            processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
            return;
        }
        // CREATED / CUSTOMER_MESSAGE are partner-only (PartnerEventListener); the customer never mails themselves.
        // D134: DECIDED (outcome of a dispute) mails like an answer; COMPANY_QUESTION goes to the company only.
        if (!"ANSWERED".equals(e.getKind()) && !"CLOSED".equals(e.getKind()) && !"DECIDED".equals(e.getKind())) return;
        if (processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) {
            log.debug("Tekrar eden event atlanıyor: {}", e.getEventId());
            return;
        }
        com.waylo.notificationservice.text.MailText t = com.waylo.notificationservice.service.RecipientLanguage.of(languages, e.getCustomerId());
        String subjectKey = "CLOSED".equals(e.getKind()) ? CLOSED_SUBJECT : ANSWERED_SUBJECT;
        String subject = subject(t.t(subjectKey), e.getSubject());
        String topic = e.getOrderId() == null || "DATE_CHANGE".equals(e.getTopic()) ? topicLabel(e.getTopic(), t) : null;
        String body = body(e.getSubject(), topic, "ANSWERED".equals(e.getKind()) ? preview(e) : null, appBaseUrl, t);
        sendCustomerEmail(e, subject, body, t.stored());
        processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
    }

    /**
     * Case subject, the hint and a direct link to the customer's support page (walkthrough F40: the mail named the
     * Destek page but gave no link). Support block A2: only the first sentence of the answer is shown, read from crm.
     */
    static String body(String caseSubject, String appBaseUrl) {
        return body(caseSubject, null, appBaseUrl);
    }

    /** Turkish label of a case topic (crm SupportCaseUpdatedEvent.topic), null for none or an unknown one. */
    static String topicLabel(String topic) {
        return topicLabel(topic, com.waylo.notificationservice.text.MailText.TR);
    }

    static String topicLabel(String topic, com.waylo.notificationservice.text.MailText t) {
        if (topic == null) return null;
        return switch (topic) {
            case "GENERAL" -> t.t("Genel soru");
            case "BEFORE_ORDER" -> t.t("Satın almadan önce bir soru");
            case "ACCESSIBILITY" -> t.t("Erişilebilirlik ve özel ihtiyaç");
            case "BUSINESS" -> t.t("İşletme başvurusu ve panel");
            case "PERSONAL_DATA" -> t.t("Kişisel verilerim (KVKK)");
            case "DATE_CHANGE" -> t.t("Tarih değişikliği");
            default -> null;
        };
    }

    static String body(String caseSubject, String topic, String appBaseUrl) {
        return body(caseSubject, topic, appBaseUrl, com.waylo.notificationservice.text.MailText.TR);
    }

    /** topic: the label of a case without an order, printed as "Talep türü: ..."; null leaves the line out. */
    static String body(String caseSubject, String topic, String appBaseUrl, com.waylo.notificationservice.text.MailText t) {
        return body(caseSubject, topic, null, appBaseUrl, t);
    }

    /** preview: first sentence of the answer (A2), printed as "Yanıtın başı: ..."; null leaves the line out. */
    static String body(String caseSubject, String topic, String preview, String appBaseUrl, com.waylo.notificationservice.text.MailText t) {
        StringBuilder sb = new StringBuilder();
        if (caseSubject != null && !caseSubject.isBlank()) sb.append(caseSubject).append("\n\n");
        if (topic != null) sb.append(t.t("Talep türü: {topic}", "topic", topic)).append("\n\n");
        if (preview != null && !preview.isBlank()) sb.append(t.t("Yanıtın başı: \"{preview}\"", "preview", preview.strip())).append("\n\n");
        sb.append(t.t(HINT));
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        if (!base.isEmpty()) sb.append("\n").append(t.t("Destek taleplerim: {url}", "url", base + "/support"));
        return sb.toString();
    }

    /** Support block A2: the case name in the subject, so the mail and the bell say which case ("...: Tarih değişikliği"). */
    static String subject(String base, String caseSubject) {
        if (caseSubject == null || caseSubject.isBlank()) return base;
        String name = caseSubject.strip();
        return base + ": " + (name.length() > 80 ? name.substring(0, 79).strip() + "…" : name);
    }

    /** Fails soft: without the preview the mail still goes out. */
    private String preview(SupportCaseUpdatedEvent e) {
        if (support == null || e.getCaseId() == null) return null;
        try {
            com.waylo.notificationservice.client.CrmSupportClient.AnswerPreview p = support.answerPreview(e.getCaseId());
            return p == null ? null : p.preview();
        } catch (Exception ex) {
            log.warn("Answer preview unavailable for case {}: {}", e.getCaseId(), ex.getMessage());
            return null;
        }
    }

    /** Fails soft like BookingEventListener: no e-mail found means log and skip, never fail the event. */
    private void sendCustomerEmail(SupportCaseUpdatedEvent e, String subject, String body, String language) {
        String recipient;
        try {
            CrmServiceClient.CustomerLookupResponse response = crmServiceClient.getById(e.getCustomerId());
            if (response == null || !response.success() || response.data() == null || response.data().email() == null) {
                log.warn("Customer lookup returned no email for customerId={}, skipping notification", e.getCustomerId());
                return;
            }
            recipient = response.data().email();
        } catch (Exception ex) {
            log.warn("Customer lookup failed for customerId={}: {}, skipping notification", e.getCustomerId(), ex.getMessage());
            return;
        }
        notificationService.send(new NotificationRequest(
                e.getCustomerId(), null, NotificationType.EMAIL, recipient, subject, body, language));
    }
}
