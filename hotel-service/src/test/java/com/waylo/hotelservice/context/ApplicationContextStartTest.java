package com.waylo.hotelservice.context;

import com.waylo.hotelservice.client.AuthAccessClient;
import com.waylo.hotelservice.client.OrderItemClient;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.kafka.config.AbstractKafkaListenerContainerFactory;
import org.springframework.kafka.config.KafkaListenerEndpointRegistry;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The whole application context starts once against a real Postgres (Flyway + ddl validate), with every Kafka
 * listener container created but not started and the Feign clients mocked. A bean cycle, a missing bean or a
 * listener that names an unknown container factory turns this red (06:52 on 01.01.2027: AccountDeletionListener
 * held its own container factory, "Requested bean is currently in creation"; unit tests and slices could not see it).
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:tc:postgresql:16-alpine:///hotel_context",
        "spring.datasource.driver-class-name=org.testcontainers.jdbc.ContainerDatabaseDriver",
        "spring.datasource.password=test",
        "spring.cloud.config.enabled=false",
        "spring.config.import=",
        "eureka.client.enabled=false",
        "spring.cloud.discovery.enabled=false",
        "spring.kafka.bootstrap-servers=localhost:1",
        "spring.kafka.listener.auto-startup=false",
        "waylo.automation.enabled=false",
        "waylo.hotel.documents-dir=${java.io.tmpdir}/hotel-context-docs",
        "HOTEL_DOCUMENTS_DIR=${java.io.tmpdir}/hotel-context-docs",
        "HOTEL_MEDIA_DIR=${java.io.tmpdir}/hotel-context-media"
})
@Testcontainers
class ApplicationContextStartTest {

    @MockitoBean AuthAccessClient authAccessClient;
    @MockitoBean OrderItemClient orderItemClient;

    @Autowired KafkaListenerEndpointRegistry listeners;

    @TestConfiguration
    static class ListenersStayStopped {
        /** Custom container factories ignore spring.kafka.listener.auto-startup: keep every container created but stopped. */
        @Bean
        static BeanPostProcessor kafkaFactoriesDoNotStart() {
            return new BeanPostProcessor() {
                @Override
                public Object postProcessAfterInitialization(Object bean, String name) {
                    if (bean instanceof AbstractKafkaListenerContainerFactory<?, ?, ?> f) f.setAutoStartup(false);
                    return bean;
                }
            };
        }
    }

    @Test
    void contextStartsWithEveryKafkaListenerCreated() {
        assertThat(listeners.getListenerContainers()).isNotEmpty();
        assertThat(listeners.getListenerContainers()).allSatisfy(c -> assertThat(c.isRunning()).isFalse());
    }
}
