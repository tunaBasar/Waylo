package com.waylo.hotelservice.event;

import com.waylo.hotelservice.repository.ReviewRepository;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.config.ConcurrentKafkaListenerContainerFactory;
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;
import org.springframework.kafka.listener.ContainerProperties;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;
import java.util.UUID;

/**
 * D135: when a customer closes the account (auth-events USER_DELETED, the event crm-service already anonymizes on), the
 * name of their hotel reviews is removed; score and text stay, the screens show "Waylo misafiri". The payload is a JSON
 * string like crm reads it, so this listener has its own String consumer (the service's default one reads typed JSON).
 * Runs without TenantContext, so row level security is in SERVICE mode.
 */
@Configuration
public class AccountDeletionListener {

    private static final Logger log = LoggerFactory.getLogger(AccountDeletionListener.class);
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final ReviewRepository reviews;
    private final String bootstrapServers;

    public AccountDeletionListener(ReviewRepository reviews,
                                   @Value("${spring.kafka.bootstrap-servers}") String bootstrapServers) {
        this.reviews = reviews;
        this.bootstrapServers = bootstrapServers;
    }

    @Bean
    public ConcurrentKafkaListenerContainerFactory<String, String> authEventsContainerFactory() {
        ConcurrentKafkaListenerContainerFactory<String, String> f = new ConcurrentKafkaListenerContainerFactory<>();
        f.setConsumerFactory(new DefaultKafkaConsumerFactory<>(Map.of(
                ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers,
                ConsumerConfig.GROUP_ID_CONFIG, "hotel-service-auth-events",
                ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest",
                ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false,
                ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class,
                ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class)));
        f.getContainerProperties().setAckMode(ContainerProperties.AckMode.MANUAL_IMMEDIATE);
        return f;
    }

    @KafkaListener(topics = "auth-events", groupId = "hotel-service-auth-events", containerFactory = "authEventsContainerFactory")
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
