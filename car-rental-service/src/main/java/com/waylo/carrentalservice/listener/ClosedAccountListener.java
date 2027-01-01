package com.waylo.carrentalservice.listener;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.waylo.carrentalservice.service.DriverLicenceService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

import java.util.UUID;

/** D144 2: USER_DELETED deletes the driving licence and its photos (nobody needs them after the closing). Idempotent. */
@Component
public class ClosedAccountListener {

    private static final Logger log = LoggerFactory.getLogger(ClosedAccountListener.class);
    private static final ObjectMapper JSON = new ObjectMapper();

    private final DriverLicenceService licences;

    public ClosedAccountListener(DriverLicenceService licences) {
        this.licences = licences;
    }

    @KafkaListener(topics = "auth-events", groupId = "car-rental-auth-events", containerFactory = "authEventsListenerFactory")
    public void onAuthEvent(String raw) throws Exception {
        JsonNode node = JSON.readTree(raw);
        if (!"USER_DELETED".equals(node.path("eventType").asText(""))) return;
        String id = node.path("userId").asText(null);
        if (id == null) return;
        if (licences.deleteForClosedAccount(UUID.fromString(id))) log.info("Closed account: driving licence and photos deleted");
    }
}
