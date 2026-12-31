package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.domain.ProcessedEvent;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * PERSONA-FIXES-CONTRACT.md 12.11: ORDER_CANCELLED of a paid split order -> every payer with an amount gets his own e-mail
 * and notification ("Payınızdan ₺1.000,00 iade edildi. ..."). Own consumer group, so the order mail of
 * {@link OrderEventListener} is untouched; dedupe per event and payer.
 */
@Component
public class SplitRefundListener {

    private static final Logger log = LoggerFactory.getLogger(SplitRefundListener.class);
    static final String GROUP = "notification-service-split-refund";

    private final ProcessedEventRepository processedEventRepository;
    private final CrmServiceClient crmServiceClient;
    private final NotificationService notificationService;
    private final com.waylo.notificationservice.service.RecipientLanguage languages;

    public SplitRefundListener(ProcessedEventRepository processedEventRepository, CrmServiceClient crmServiceClient,
                               NotificationService notificationService, com.waylo.notificationservice.service.RecipientLanguage languages) {
        this.processedEventRepository = processedEventRepository;
        this.crmServiceClient = crmServiceClient;
        this.notificationService = notificationService;
        this.languages = languages;
    }

    @KafkaListener(topics = "order-events", groupId = GROUP, containerFactory = "kafkaListenerContainerFactory")
    public void handle(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        if (record.value() instanceof OrderEvent e) notifyPayers(e);
        ack.acknowledge();
    }

    void notifyPayers(OrderEvent e) {
        for (OrderEvent.PayerRefund p : SplitRefundTexts.payers(e)) {
            String key = UUID.nameUUIDFromBytes((e.getEventId() + ":refund:" + p.userId()).getBytes(StandardCharsets.UTF_8)).toString();
            if (processedEventRepository.existsByEventIdAndConsumerGroup(key, GROUP)) continue;
            com.waylo.notificationservice.text.MailText t = com.waylo.notificationservice.service.RecipientLanguage.of(languages, p.userId());
            String[] text = SplitRefundTexts.payerText(e, p, t);
            String email = lookupEmail(p.userId());
            if (email != null) {
                notificationService.send(new NotificationRequest(p.userId(), e.getOrderId(), NotificationType.EMAIL, email, text[0], text[1], t.stored()));
            }
            notificationService.send(new NotificationRequest(p.userId(), e.getOrderId(), NotificationType.PUSH, p.userId().toString(),
                    text[0], text[1].split("\n", 2)[0], t.stored()));
            processedEventRepository.save(new ProcessedEvent(key, GROUP));
        }
    }

    private String lookupEmail(UUID userId) {
        try {
            CrmServiceClient.CustomerLookupResponse r = crmServiceClient.getById(userId);
            if (r == null || !r.success() || r.data() == null || r.data().email() == null) return null;
            return r.data().email();
        } catch (RuntimeException ex) {
            log.warn("Customer lookup failed for userId={}: {}, skipping the refund e-mail", userId, ex.getMessage());
            return null;
        }
    }
}
