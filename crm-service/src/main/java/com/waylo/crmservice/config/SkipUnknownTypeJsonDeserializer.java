package com.waylo.crmservice.config;

import com.waylo.crmservice.event.IgnoredEvent;
import org.apache.kafka.common.header.Header;
import org.apache.kafka.common.header.Headers;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.support.mapping.DefaultJackson2JavaTypeMapper;
import org.springframework.kafka.support.serializer.JsonDeserializer;

import java.nio.charset.StandardCharsets;

/**
 * JsonDeserializer that turns a record whose __TypeId__ header is unmapped/untrusted (event types this
 * service does not handle, e.g. split* order events) into an {@link IgnoredEvent} instead of failing
 * to the dead-letter topic. Malformed payloads of known types still fail normally.
 */
public class SkipUnknownTypeJsonDeserializer extends JsonDeserializer<Object> {

    private static final Logger log = LoggerFactory.getLogger(SkipUnknownTypeJsonDeserializer.class);

    @Override
    public Object deserialize(String topic, Headers headers, byte[] data) {
        try {
            return super.deserialize(topic, headers, data);
        } catch (IllegalArgumentException | IllegalStateException ex) {
            Header h = headers == null ? null : headers.lastHeader(DefaultJackson2JavaTypeMapper.DEFAULT_CLASSID_FIELD_NAME);
            if (h == null || h.value() == null) {
                throw ex;
            }
            String typeId = new String(h.value(), StandardCharsets.UTF_8);
            log.debug("[CRM] Unmapped event type '{}' on {} skipped", typeId, topic);
            return new IgnoredEvent(typeId);
        }
    }
}
