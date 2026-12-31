package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.domain.ProcessedEvent;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.GroupRequestUpdatedEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

/**
 * DECISIONS-3112-CONTRACT 7.3: mails the customer about a group request (received, offer ready, accepted, declined,
 * expired, closed). The mail carries no prices or passenger data, only the link to the request page.
 */
@Component
public class GroupRequestEventListener {

    private static final Logger log = LoggerFactory.getLogger(GroupRequestEventListener.class);
    private static final String GROUP = "notification-service";

    private final ProcessedEventRepository processedEventRepository;
    private final CrmServiceClient crmServiceClient;
    private final NotificationService notificationService;
    private final String appBaseUrl;

    public GroupRequestEventListener(ProcessedEventRepository processedEventRepository, CrmServiceClient crmServiceClient,
                                     NotificationService notificationService,
                                     @Value("${waylo.mail.app-base-url:http://localhost:3000}") String appBaseUrl) {
        this.processedEventRepository = processedEventRepository;
        this.crmServiceClient = crmServiceClient;
        this.notificationService = notificationService;
        this.appBaseUrl = appBaseUrl;
    }

    @KafkaListener(topics = "group-request-events", groupId = GROUP, containerFactory = "kafkaListenerContainerFactory")
    public void handle(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        try {
            if (record.value() instanceof GroupRequestUpdatedEvent e) handleUpdated(e);
        } catch (RuntimeException ex) {
            log.error("Group request event islenirken hata: {}", ex.getMessage(), ex);
            throw ex;
        }
        ack.acknowledge();
    }

    void handleUpdated(GroupRequestUpdatedEvent e) {
        String subject = subject(e.getKind());
        if (subject == null || e.getCustomerId() == null) return;
        if (processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) return;
        String recipient = null;
        try {
            CrmServiceClient.CustomerLookupResponse r = crmServiceClient.getById(e.getCustomerId());
            if (r != null && r.success() && r.data() != null) recipient = r.data().email();
        } catch (Exception ex) {
            log.warn("Customer lookup failed for customerId={}: {}, skipping notification", e.getCustomerId(), ex.getMessage());
        }
        if (recipient != null) {
            notificationService.send(new NotificationRequest(e.getCustomerId(), null, NotificationType.EMAIL, recipient, subject,
                    body(e, appBaseUrl)));
        }
        processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
    }

    static String subject(String kind) {
        if (kind == null) return null;
        return switch (kind) {
            case "RECEIVED" -> "Grup talebinizi aldık";
            case "OFFERED" -> "Grup teklifiniz hazır";
            case "ACCEPTED" -> "Grup teklifini kabul ettiniz";
            case "DECLINED" -> "Grup teklifini reddettiniz";
            case "EXPIRED" -> "Grup teklifinin süresi doldu";
            case "CLOSED" -> "Grup talebiniz kapatıldı";
            default -> null;
        };
    }

    static String body(GroupRequestUpdatedEvent e, String appBaseUrl) {
        StringBuilder sb = new StringBuilder();
        if (e.getOrganizationName() != null && !e.getOrganizationName().isBlank()) {
            sb.append("Kurum: ").append(e.getOrganizationName().trim()).append("\n\n");
        }
        sb.append(switch (e.getKind()) {
            case "RECEIVED" -> "Grup talebiniz bize ulaştı. Operasyon ekibimiz talebinizi inceleyip size teklif hazırlayacak.";
            case "OFFERED" -> "Talebiniz için teklif hazırladık. Teklifi görmek, yazdırmak ve kabul etmek ya da reddetmek için talep sayfanızı açın.";
            case "ACCEPTED" -> "Teklifi kabul ettiniz. Ödeme bu aşamada alınmaz: operasyon ekibimiz ödeme ve sonraki adımlar için sizinle iletişime geçecek.";
            case "DECLINED" -> "Teklifi reddettiniz. Yeni bir teklif isterseniz talep sayfanızdan bize yazabilirsiniz.";
            case "EXPIRED" -> "Teklifin geçerlilik süresi doldu. Yeni bir teklif için bizimle iletişime geçebilirsiniz.";
            default -> "Grup talebiniz kapatıldı.";
        });
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        if (!base.isEmpty() && e.getRequestId() != null) sb.append("\n").append(base).append("/kurumsal/talepler/").append(e.getRequestId());
        return sb.toString();
    }
}
