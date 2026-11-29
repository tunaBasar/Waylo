package com.waylo.crmservice.config;

import com.waylo.crmservice.event.IgnoredEvent;
import org.apache.kafka.common.header.internals.RecordHeaders;
import org.junit.jupiter.api.Test;
import org.springframework.kafka.support.mapping.DefaultJackson2JavaTypeMapper;
import org.springframework.kafka.support.serializer.JsonDeserializer;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class SkipUnknownTypeJsonDeserializerTest {

    private SkipUnknownTypeJsonDeserializer deserializer() {
        SkipUnknownTypeJsonDeserializer d = new SkipUnknownTypeJsonDeserializer();
        d.configure(Map.of(
                JsonDeserializer.TRUSTED_PACKAGES, "com.waylo.*",
                JsonDeserializer.TYPE_MAPPINGS, "orderPaid:com.waylo.crmservice.event.IgnoredEvent"), false);
        return d;
    }

    private RecordHeaders typeHeader(String id) {
        RecordHeaders h = new RecordHeaders();
        h.add(DefaultJackson2JavaTypeMapper.DEFAULT_CLASSID_FIELD_NAME, id.getBytes(StandardCharsets.UTF_8));
        return h;
    }

    @Test
    void unmappedTypeIdBecomesIgnoredEvent() {
        Object v = deserializer().deserialize("order-events", typeHeader("splitInvited"),
                "{\"a\":1}".getBytes(StandardCharsets.UTF_8));
        assertThat(v).isEqualTo(new IgnoredEvent("splitInvited"));
    }

    @Test
    void mappedTypeIdStillDeserializes() {
        Object v = deserializer().deserialize("order-events", typeHeader("orderPaid"),
                "{\"typeId\":\"x\"}".getBytes(StandardCharsets.UTF_8));
        assertThat(v).isEqualTo(new IgnoredEvent("x"));
    }
}
