package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.domain.ProcessedEvent;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.FriendEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

/** friend-events (crm-service) -> in-app/push + e-mail to the recipient. Deduplicated by eventId. */
@Component
public class FriendEventListener {

    private static final Logger log = LoggerFactory.getLogger(FriendEventListener.class);
    private static final String GROUP = "notification-service";

    private final ProcessedEventRepository processedEventRepository;
    private final CrmServiceClient crmServiceClient;
    private final NotificationService notificationService;
    private final String appBaseUrl;
    private final com.waylo.notificationservice.service.RecipientLanguage languages;

    public FriendEventListener(ProcessedEventRepository processedEventRepository,
                               CrmServiceClient crmServiceClient,
                               NotificationService notificationService,
                               @Value("${waylo.mail.app-base-url:http://localhost:3000}") String appBaseUrl,
                               com.waylo.notificationservice.service.RecipientLanguage languages) {
        this.processedEventRepository = processedEventRepository;
        this.crmServiceClient = crmServiceClient;
        this.notificationService = notificationService;
        this.appBaseUrl = appBaseUrl;
        this.languages = languages;
    }

    @KafkaListener(topics = "friend-events", groupId = GROUP, containerFactory = "kafkaListenerContainerFactory")
    public void handleFriendEvent(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        try {
            if (record.value() instanceof FriendEvent e && e.getRecipientId() != null) {
                com.waylo.notificationservice.text.MailText t = com.waylo.notificationservice.service.RecipientLanguage.of(languages, e.getRecipientId());
                String[] text = text(e, appBaseUrl, t);
                if (text != null && !processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) {
                    String email = lookupEmail(e.getRecipientId());
                    if (email != null) {
                        notificationService.send(new NotificationRequest(e.getRecipientId(), null, NotificationType.EMAIL, email, text[0], text[1], t.stored()));
                    }
                    notificationService.send(new NotificationRequest(e.getRecipientId(), null, NotificationType.PUSH,
                            e.getRecipientId().toString(), text[0], text[1].split("\n", 2)[0], t.stored()));
                    processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
                }
            }
        } catch (RuntimeException ex) {
            // Propagate to the DefaultErrorHandler (retry, then <topic>.DLT). No ack here.
            log.error("Friend event islenirken hata: {}", ex.getMessage(), ex);
            throw ex;
        }
        ack.acknowledge();
    }

    /** {subject, body} or null for unknown types. */
    static String[] text(FriendEvent e, String appBaseUrl) {
        return text(e, appBaseUrl, com.waylo.notificationservice.text.MailText.TR);
    }

    /** {subject, body} in the recipient's language, or null for unknown types. */
    static String[] text(FriendEvent e, String appBaseUrl, com.waylo.notificationservice.text.MailText t) {
        String actor = e.getActorDisplayName() == null || e.getActorDisplayName().isBlank() ? t.t("Bir kullanıcı") : e.getActorDisplayName().strip();
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        String link = base.isEmpty() ? "" : "\n" + t.t("Arkadaşlar: {url}", "url", base + "/friends");
        if ("FRIEND_REQUESTED".equals(e.getEventType())) {
            return new String[]{t.t("Yeni arkadaşlık isteği"),
                    t.t("{name} size arkadaşlık isteği gönderdi. Kabul etmek için Waylo'da Arkadaşlar sayfasını açın.", "name", actor) + link};
        }
        if ("FRIEND_ACCEPTED".equals(e.getEventType())) {
            return new String[]{t.t("Arkadaşlık isteğiniz kabul edildi"),
                    t.t("{name} arkadaşlık isteğinizi kabul etti. Artık hesabı birlikte bölüşebilirsiniz.", "name", actor) + link};
        }
        return null;
    }

    private String lookupEmail(java.util.UUID customerId) {
        try {
            CrmServiceClient.CustomerLookupResponse r = crmServiceClient.getById(customerId);
            if (r == null || !r.success() || r.data() == null || r.data().email() == null) {
                log.warn("Customer lookup returned no email for customerId={}, skipping e-mail", customerId);
                return null;
            }
            return r.data().email();
        } catch (Exception ex) {
            log.warn("Customer lookup failed for customerId={}: {}, skipping e-mail", customerId, ex.getMessage());
            return null;
        }
    }
}
