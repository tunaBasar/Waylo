package com.waylo.hotelservice.event;

import com.waylo.hotelservice.config.AuthEventsConsumerConfig;
import com.waylo.hotelservice.repository.ReviewRepository;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.UUID;

/**
 * D135: when a customer closes the account (auth-events USER_DELETED, the event crm-service already anonymizes on), the
 * name of their hotel reviews is removed; score and text stay, the screens show "Waylo misafiri". The payload is a JSON
 * string like crm reads it, so this listener has its own String consumer (AuthEventsConsumerConfig; the default one reads typed JSON).
 * Runs without TenantContext, so row level security is in SERVICE mode.
 */
@Component
public class AccountDeletionListener {

    private static final Logger log = LoggerFactory.getLogger(AccountDeletionListener.class);
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final ReviewRepository reviews;

    public AccountDeletionListener(ReviewRepository reviews) {
        this.reviews = reviews;
    }

    @KafkaListener(topics = "auth-events", groupId = AuthEventsConsumerConfig.GROUP, containerFactory = "authEventsContainerFactory")
    @Transactional
    public void onAuthEvent(ConsumerRecord<String, String> record, Acknowledgment ack) {
        handle(record.value());
        ack.acknowledge();
    }

    /** Returns the number of reviews whose name was removed (0 for every other event or a bad payload). */
    int handle(String raw) {
        if (raw == null || raw.isBlank()) return 0;
        JsonNode node;
        try {
            node = JSON.readTree(raw);
        } catch (RuntimeException e) {
            log.warn("auth event is not JSON, skipped");
            return 0;
        }
        if (!"USER_DELETED".equals(node.path("eventType").asText(""))) return 0;
        String id = node.path("userId").asText(null);
        if (id == null) return 0;
        int n = reviews.clearReviewerName(UUID.fromString(id));
        if (n > 0) log.info("Reviewer name removed from {} reviews of a closed account", n);
        return n;
    }
}
