package com.waylo.crmservice.listener;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.waylo.crmservice.repository.CustomerRepository;
import com.waylo.crmservice.service.CustomerService;
import com.waylo.crmservice.service.IdempotencyService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Keeps a CRM customer for every auth user, with Customer.id == auth userId. Bookings and
 * orders carry the auth userId as customerId, so without this link notification-service and
 * crm loyalty processing cannot resolve the customer.
 *
 * auth-service publishes auth-events as a JSON string (KafkaTemplate&lt;String, String&gt;), so the
 * record value arrives as a String and is parsed here. Every auth event type (VERIFICATION,
 * WELCOME, PASSWORD_RESET) triggers the idempotent upsert, which also backfills users that
 * registered before this listener existed.
 */
@Component
public class AuthEventListener {

    private static final Logger log = LoggerFactory.getLogger(AuthEventListener.class);
    private static final String GROUP = "crm-service";
    private static final ObjectMapper JSON = new ObjectMapper();

    private final CustomerService customerService;
    private final CustomerRepository customerRepository;
    private final IdempotencyService idempotencyService;

    private final com.waylo.crmservice.service.ClosedAccountEraser eraser;

    public AuthEventListener(CustomerService customerService, CustomerRepository customerRepository,
                             IdempotencyService idempotencyService, com.waylo.crmservice.service.ClosedAccountEraser eraser) {
        this.eraser = eraser;
        this.idempotencyService = idempotencyService;
        this.customerService = customerService;
        this.customerRepository = customerRepository;
    }

    @KafkaListener(topics = "auth-events", groupId = GROUP,
            containerFactory = "kafkaListenerContainerFactory")
    public void handleAuthEvent(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        try {
            process(record);
        } catch (RuntimeException ex) {
            // Propagate to the DefaultErrorHandler (retry, then <topic>.DLT). No ack here.
            log.error("[CRM] Auth event islenirken hata: {}", ex.getMessage(), ex);
            throw ex;
        }
        ack.acknowledge();
    }

    private void process(ConsumerRecord<String, Object> record) {
        try {
            Object value = record.value();
            if (!(value instanceof String raw)) {
                log.warn("[CRM] Beklenmeyen auth event payload tipi: {}",
                        value == null ? "null" : value.getClass().getName());
                return;
            }
            JsonNode node = JSON.readTree(raw);
            String userIdText = node.path("userId").asText(null);
            String email = node.path("email").asText(null);
            if (userIdText == null) {
                log.warn("[CRM] auth event userId/email eksik, atlaniyor (offset={})", record.offset());
                return;
            }
            UUID userId = UUID.fromString(userIdText);
            String eventType = node.path("eventType").asText("");
            if ("USER_DELETED".equals(eventType)) {
                customerRepository.findById(userId).filter(c -> c.isActive()).ifPresent(c -> {
                    c.setEmail("deleted+" + userId + "@deleted.invalid"); c.setFirstName("Silinmiş"); c.setLastName("Kullanıcı");
                    c.setPhone(null); c.setPassportNumber(null); c.setActive(false); customerRepository.save(c);
                });
                eraser.erase(userId); // D144 2, idempotent
                return;
            }
            if ("PROFILE_UPDATED".equals(eventType) || "USER_UPDATED".equals(eventType)) {
                String eventId = node.path("eventId").asText(null);
                if (eventId != null && idempotencyService.isProcessed(eventId)) return;
                var existing = customerRepository.findById(userId);
                if (existing.isEmpty() && email != null && !email.isBlank()) {
                    // No linked customer: link a manual CRM record with the same email (update events never create).
                    if (customerRepository.linkByEmail(userId, email.trim().toLowerCase()) > 0)
                        log.info("[CRM] USER_UPDATED ile mevcut musteri baglandi - customerId={}", userId);
                    if (eventId != null) idempotencyService.markProcessed(eventId);
                    return;
                }
                existing.filter(c -> c.isActive()).ifPresent(c -> {
                    String[] n = node.path("name").asText("").trim().split("\\s+", 2);
                    c.setFirstName(n.length > 0 ? n[0] : ""); c.setLastName(n.length > 1 ? n[1] : "");
                    if (email != null) {
                        String normalized = email.trim().toLowerCase();
                        boolean takenByOther = customerRepository.findByEmail(normalized).filter(o -> !userId.equals(o.getId())).isPresent();
                        if (takenByOther) log.warn("[CRM] Yeni e-posta baska bir musteride kayitli, e-posta guncellenmedi - userId={}", userId);
                        else c.setEmail(normalized);
                    }
                    customerRepository.save(c);
                });
                if (eventId != null) idempotencyService.markProcessed(eventId);
                return;
            }
            if (email == null || email.isBlank()) {
                log.warn("[CRM] auth event email eksik, atlaniyor (offset={})", record.offset());
                return;
            }
            boolean created = customerService.ensureCustomerForUser(userId, node.path("name").asText(""), email);
            if (created) {
                log.info("[CRM] Auth kullanicisi icin musteri olusturuldu veya mevcut musteriye baglandi - customerId={}", userId);
            } else if (!customerRepository.existsById(userId)) {
                log.warn("[CRM] Musteri olusturulamadi, e-posta baska bir musteride kayitli - userId={}", userId);
            }
        } catch (com.fasterxml.jackson.core.JsonProcessingException ex) {
            throw new IllegalArgumentException("Malformed auth event JSON", ex); // non-retryable -> DLT
        }
    }
}
