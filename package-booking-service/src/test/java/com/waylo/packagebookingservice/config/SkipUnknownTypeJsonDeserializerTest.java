package com.waylo.packagebookingservice.config;

import com.waylo.packagebookingservice.event.FlightCancelledEvent;
import org.apache.kafka.common.header.internals.RecordHeaders;
import org.junit.jupiter.api.Test;
import org.springframework.kafka.support.serializer.JsonDeserializer;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** flight-events: only flightCancelled is mapped; other types (flightCreated) are skipped quietly, not logged as errors. */
class SkipUnknownTypeJsonDeserializerTest {

    private static SkipUnknownTypeJsonDeserializer deserializer() {
        SkipUnknownTypeJsonDeserializer d = new SkipUnknownTypeJsonDeserializer();
        d.configure(Map.of(JsonDeserializer.TRUSTED_PACKAGES, "com.waylo.*",
                JsonDeserializer.TYPE_MAPPINGS, KafkaConsumerConfig.FLIGHT_TYPE_MAPPINGS,
                JsonDeserializer.USE_TYPE_INFO_HEADERS, true), false);
        return d;
    }

    private static RecordHeaders typed(String typeId) {
        RecordHeaders h = new RecordHeaders();
        h.add("__TypeId__", typeId.getBytes(StandardCharsets.UTF_8));
        return h;
    }

    @Test
    void flightCancelledIsMapped() {
        Object v = deserializer().deserialize("flight-events", typed("flightCancelled"),
                "{\"flightNumber\":\"TK100\"}".getBytes(StandardCharsets.UTF_8));
        assertThat(v).isInstanceOf(FlightCancelledEvent.class);
        assertThat(((FlightCancelledEvent) v).getFlightNumber()).isEqualTo("TK100");
    }

    @Test
    void unmappedTypeIsIgnored() {
        Object v = deserializer().deserialize("flight-events", typed("flightCreated"),
                "{\"flightNumber\":\"TK100\"}".getBytes(StandardCharsets.UTF_8));
        assertThat(v).isSameAs(SkipUnknownTypeJsonDeserializer.IGNORED);
    }

    @Test
    void noTypeHeaderIsNotAFlightCancelledEvent() {
        // spring-kafka 4: no __TypeId__ and no default type does not throw, the payload comes back as a plain Map
        Object v = deserializer().deserialize("flight-events", new RecordHeaders(),
                "{\"flightNumber\":\"TK100\"}".getBytes(StandardCharsets.UTF_8));
        assertThat(v).isNotInstanceOf(FlightCancelledEvent.class).isNotSameAs(SkipUnknownTypeJsonDeserializer.IGNORED);
    }
}
