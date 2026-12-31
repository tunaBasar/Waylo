package com.waylo.packagebookingservice.config;

import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.ConcurrentKafkaListenerContainerFactory;
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;
import org.springframework.kafka.support.serializer.ErrorHandlingDeserializer;
import org.springframework.kafka.support.serializer.JsonDeserializer;

import java.util.HashMap;
import java.util.Map;

/**
 * DECISIONS-3112 2.3: car-rental-service "car-rental-events". Only carLicenceDeadline is mapped here; every other token
 * (carRentalReturned of the car return lane, ...) becomes {@link SkipUnknownTypeJsonDeserializer#IGNORED} and is skipped
 * without an error and without a retry. The listener sets its own group id.
 */
@Configuration
public class CarLicenceKafkaConfig {

    static final String CAR_LICENCE_TYPE_MAPPINGS =
            "carLicenceDeadline:com.waylo.packagebookingservice.event.CarLicenceDeadlineEvent";

    private final String bootstrapServers;

    public CarLicenceKafkaConfig(@Value("${spring.kafka.bootstrap-servers}") String bootstrapServers) {
        this.bootstrapServers = bootstrapServers;
    }

    @Bean
    public ConcurrentKafkaListenerContainerFactory<String, Object> carLicenceEventsListenerContainerFactory() {
        Map<String, Object> props = new HashMap<>();
        props.put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers);
        props.put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, ErrorHandlingDeserializer.class);
        props.put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, ErrorHandlingDeserializer.class);
        props.put(ErrorHandlingDeserializer.KEY_DESERIALIZER_CLASS, StringDeserializer.class);
        props.put(ErrorHandlingDeserializer.VALUE_DESERIALIZER_CLASS, SkipUnknownTypeJsonDeserializer.class);
        props.put(JsonDeserializer.TRUSTED_PACKAGES, "com.waylo.*");
        props.put(JsonDeserializer.TYPE_MAPPINGS, CAR_LICENCE_TYPE_MAPPINGS);
        props.put(JsonDeserializer.USE_TYPE_INFO_HEADERS, true);
        // a cancel must not be lost when this consumer group starts after the first event
        props.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        props.put(ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false);
        ConcurrentKafkaListenerContainerFactory<String, Object> factory = new ConcurrentKafkaListenerContainerFactory<>();
        factory.setConsumerFactory(new DefaultKafkaConsumerFactory<>(props));
        factory.getContainerProperties().setAckMode(
                org.springframework.kafka.listener.ContainerProperties.AckMode.MANUAL_IMMEDIATE);
        return factory;
    }
}
