package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.client.AuthOrganizationClient;
import com.waylo.notificationservice.domain.ProcessedEvent;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.PaymentCompletedEvent;
import com.waylo.notificationservice.event.PaymentRefundedEvent;
import com.waylo.notificationservice.event.PayoutFailedEvent;
import com.waylo.notificationservice.event.PayoutPaidEvent;
import com.waylo.notificationservice.event.PayoutRequestedEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

@Component
public class PaymentEventListener {

    private static final Logger log = LoggerFactory.getLogger(PaymentEventListener.class);
    private static final String GROUP = "notification-service";

    private final ProcessedEventRepository processedEventRepository;
    private final NotificationService notificationService;
    private final AuthOrganizationClient authOrganizationClient;
    private final String adminEmails;
    private final String appBaseUrl;

    public PaymentEventListener(ProcessedEventRepository processedEventRepository, NotificationService notificationService,
                                AuthOrganizationClient authOrganizationClient,
                                @Value("${waylo.notifications.admin-emails:}") String adminEmails,
                                @Value("${waylo.mail.app-base-url:http://localhost:3000}") String appBaseUrl) {
        this.processedEventRepository = processedEventRepository;
        this.notificationService = notificationService;
        this.authOrganizationClient = authOrganizationClient;
        this.adminEmails = adminEmails;
        this.appBaseUrl = appBaseUrl;
    }

    @KafkaListener(topics = "payment-events", groupId = GROUP,
            containerFactory = "kafkaListenerContainerFactory")
    public void handlePaymentEvent(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        Object event = record.value();
        try {
            if (event instanceof PaymentCompletedEvent e) {
                handlePaymentCompleted(e);
            } else if (event instanceof PaymentRefundedEvent e) {
                handlePaymentRefunded(e);
            } else if (event instanceof PayoutPaidEvent e) {
                handlePayoutPaid(e);
            } else if (event instanceof PayoutFailedEvent e) {
                handlePayoutFailed(e);
            } else if (event instanceof PayoutRequestedEvent e) {
                handlePayoutRequested(e);
            } else {
                log.warn("Bilinmeyen payment event tipi: {}", event == null ? "null" : event.getClass().getSimpleName());
            }
        } catch (RuntimeException ex) {
            // Propagate to the DefaultErrorHandler (retry, then <topic>.DLT). No ack here.
            log.error("Payment event islenirken hata: {}", ex.getMessage(), ex);
            throw ex;
        }
        ack.acknowledge();
    }

    private void handlePaymentCompleted(PaymentCompletedEvent event) {
        if (isDuplicate(event.getEventId())) return;
        log.info("[NOTIFICATION] Odeme tamamlandi - paymentId={}, bookingId={}, tutar={} {}",
                event.getPaymentId(), event.getBookingId(), event.getAmount(), event.getTransactionRef());
        markProcessed(event.getEventId());
    }

    private void handlePaymentRefunded(PaymentRefundedEvent event) {
        if (isDuplicate(event.getEventId())) return;
        log.info("[NOTIFICATION] Odeme iade edildi - paymentId={}, bookingId={}",
                event.getPaymentId(), event.getBookingId());
        markProcessed(event.getEventId());
    }

    /** PAYOUT_PAID: email to the requesting owner (recipientEmail of the event). Only the last 2 IBAN digits are ever shown. */
    private void handlePayoutPaid(PayoutPaidEvent e) {
        if (isDuplicate(e.getEventId())) return;
        String body = "Ödeme talebiniz tamamlandı. Tutar: " + money(e.getAmount(), e.getCurrency())
                + ". Hesap: " + maskedIban(e.getIbanLast4()) + ". Banka referansı: " + e.getReference() + ".";
        sendPayoutEmail(e.getRecipientEmail(), e.getRequestedByUserId(), e.getPayoutId(), "Ödemeniz yapıldı", body, e.getEventId());
    }

    private void handlePayoutFailed(PayoutFailedEvent e) {
        if (isDuplicate(e.getEventId())) return;
        String body = "Ödeme talebiniz işlenemedi. Tutar: " + money(e.getAmount(), e.getCurrency())
                + ". Neden: " + e.getReason() + ". Bakiyeniz iade edildi, yeni talep oluşturabilirsiniz.";
        sendPayoutEmail(e.getRecipientEmail(), e.getRequestedByUserId(), e.getPayoutId(), "Ödemeniz yapılamadı", body, e.getEventId());
    }

    /** PAYOUT_REQUESTED (D78): one e-mail per admin recipient from waylo.notifications.admin-emails. Empty list: one INFO line, nothing sent. */
    private void handlePayoutRequested(PayoutRequestedEvent e) {
        if (isDuplicate(e.getEventId())) return;
        List<String> recipients = Arrays.stream((adminEmails == null ? "" : adminEmails).split(","))
                .map(String::trim).filter(s -> !s.isEmpty()).distinct().toList();
        if (recipients.isEmpty()) {
            log.info("Yeni hakediş talebi {} için yönetici e-posta adresi tanımlı değil (WAYLO_ADMIN_NOTIFY_EMAILS), e-posta gönderilmedi", e.getPayoutId());
        } else {
            String base = appBaseUrl == null ? "" : appBaseUrl.trim();
            while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
            String body = "Yeni bir hakediş talebi oluşturuldu.\n"
                    + "İşletme: " + organizationLabel(e) + "\n"
                    + "Tutar: " + trMoney(e.getAmount(), e.getCurrency()) + "\n"
                    + "Talebi inceleyin: " + base + "/admin/payouts";
            for (String to : recipients) {
                notificationService.send(new NotificationRequest(e.getOrganizationId() != null ? e.getOrganizationId() : e.getPayoutId(),
                        e.getPayoutId(), NotificationType.EMAIL, to, "Yeni hakediş talebi", body));
            }
        }
        markProcessed(e.getEventId());
    }

    private String organizationLabel(PayoutRequestedEvent e) {
        if (e.getOrganizationName() != null && !e.getOrganizationName().isBlank()) return e.getOrganizationName();
        if (e.getOrganizationId() == null) return "Bilinmiyor";
        try {
            AuthOrganizationClient.OrganizationDetail d = authOrganizationClient.organization(e.getOrganizationId());
            if (d != null && d.name() != null && !d.name().isBlank()) return d.name();
        } catch (RuntimeException ex) {
            log.warn("İşletme adı alınamadı ({}): {}", e.getOrganizationId(), ex.getMessage());
        }
        return e.getOrganizationId().toString();
    }

    /** Turkish money format "5.000,00 TL". */
    static String trMoney(BigDecimal v, String currency) {
        BigDecimal x = (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_EVEN);
        DecimalFormat f = new DecimalFormat("#,##0.00", DecimalFormatSymbols.getInstance(Locale.forLanguageTag("tr-TR")));
        return f.format(x) + " " + ("TRY".equals(currency) ? "TL" : currency);
    }

    private void sendPayoutEmail(String recipient, java.util.UUID userId, java.util.UUID payoutId, String subject, String body, String eventId) {
        if (recipient == null || recipient.isBlank() || userId == null) {
            log.warn("Payout event {} has no recipient email, skipping notification", eventId);
        } else {
            notificationService.send(new NotificationRequest(userId, payoutId, NotificationType.EMAIL, recipient, subject, body));
        }
        markProcessed(eventId);
    }

    static String maskedIban(String last4) {
        String two = last4 != null && last4.length() >= 2 ? last4.substring(last4.length() - 2) : "**";
        return "TR** **** **** **** **** **" + two;
    }

    static String money(BigDecimal v, String currency) {
        BigDecimal x = (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_EVEN);
        return x.toPlainString() + " " + ("TRY".equals(currency) ? "TL" : currency);
    }

    private boolean isDuplicate(String eventId) {
        if (processedEventRepository.existsByEventIdAndConsumerGroup(eventId, GROUP)) {
            log.debug("Tekrar eden event atlanıyor: {}", eventId);
            return true;
        }
        return false;
    }

    private void markProcessed(String eventId) {
        processedEventRepository.save(new ProcessedEvent(eventId, GROUP));
    }
}
