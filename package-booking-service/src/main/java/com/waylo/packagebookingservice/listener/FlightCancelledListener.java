package com.waylo.packagebookingservice.listener;

import com.waylo.packagebookingservice.dto.FlightAffectedItem;
import com.waylo.packagebookingservice.event.FlightCancelledEvent;
import com.waylo.packagebookingservice.service.FlightCarrierCancelService;
import com.waylo.packagebookingservice.service.OrderService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/**
 * FLIGHT-AGENT-CONTRACT.md 1.4 trigger: when flight-service cancels a flight, every paid order with that flight gets the
 * fare and the service fee back. Idempotent end to end (escrow and fee refund are per item), so a redelivery is harmless.
 * A failure propagates (no ack) so the container retries; other orders of the same event are refunded on the retry too.
 */
@Component
public class FlightCancelledListener {

    static final String REASON = "Uçuşunuz havayolu tarafından iptal edildi. Bilet bedeli ve hizmet bedeli iade edildi.";
    private static final Logger log = LoggerFactory.getLogger(FlightCancelledListener.class);

    private final OrderService orderService;
    private final FlightCarrierCancelService carrierCancel;

    public FlightCancelledListener(OrderService orderService, FlightCarrierCancelService carrierCancel) {
        this.orderService = orderService;
        this.carrierCancel = carrierCancel;
    }

    @KafkaListener(topics = "flight-events", groupId = "package-booking-service-flight-cancel",
            containerFactory = "flightEventsListenerContainerFactory")
    public void onFlightEvent(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        if (record.value() instanceof FlightCancelledEvent e) handle(e);
        ack.acknowledge();
    }

    void handle(FlightCancelledEvent e) {
        if (e.getFlightNumber() == null || e.getFlightNumber().isBlank()) return;
        LocalDate day = e.getDepartureTime() == null ? null : e.getDepartureTime().atZone(ZoneOffset.UTC).toLocalDate();
        Set<UUID> orders = new LinkedHashSet<>();
        for (FlightAffectedItem i : orderService.findAffectedFlightItems(e.getFlightNumber(), day)) orders.add(i.orderId());
        log.info("Flight {} cancelled by the airline: refunding {} order(s)", e.getFlightNumber(), orders.size());
        for (UUID orderId : orders) carrierCancel.cancel(orderId, e.getFlightNumber(), REASON);
    }
}
