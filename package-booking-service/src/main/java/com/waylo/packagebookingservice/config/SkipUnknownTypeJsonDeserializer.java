package com.waylo.packagebookingservice.config;

import org.apache.kafka.common.header.Header;
import org.apache.kafka.common.header.Headers;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.support.mapping.DefaultJackson2JavaTypeMapper;
import org.springframework.kafka.support.serializer.JsonDeserializer;

import java.nio.charset.StandardCharsets;

/**
 * flight-events carries flightCreated, flightCancelled and more; package-booking maps only flightCancelled. A record whose
 * __TypeId__ is not mapped becomes {@link #IGNORED} (debug log, no error, no DLT) instead of a deserialization failure.
 * Malformed payloads of the mapped type, or records without a type header, still fail normally.
 */
public class SkipUnknownTypeJsonDeserializer extends JsonDeserializer<Object> {

    /** Marker value for an unmapped event type; listeners ignore it. */
    public static final Object IGNORED = new Object() {
        @Override public String toString() { return "IGNORED_EVENT"; }
    };

    private static final Logger log = LoggerFactory.getLogger(SkipUnknownTypeJsonDeserializer.class);

    @Override
    public Object deserialize(String topic, Headers headers, byte[] data) {
        try {
            return super.deserialize(topic, headers, data);
        } catch (IllegalArgumentException | IllegalStateException ex) {
            Header h = headers == null ? null : headers.lastHeader(DefaultJackson2JavaTypeMapper.DEFAULT_CLASSID_FIELD_NAME);
            if (h == null || h.value() == null) throw ex;
            log.debug("Unmapped event type '{}' on {} skipped", new String(h.value(), StandardCharsets.UTF_8), topic);
            return IGNORED;
        }
    }
}
