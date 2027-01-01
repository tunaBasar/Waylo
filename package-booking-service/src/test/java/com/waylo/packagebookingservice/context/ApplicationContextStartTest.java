package com.waylo.packagebookingservice.context;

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
 * listener that names an unknown container factory turns this red (hotel-service 01.01.2027 06:52: a listener held its
 * own container factory, "Requested bean is currently in creation"; unit tests and slices could not see it).
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:tc:postgresql:16-alpine:///package_context",
        "spring.datasource.driver-class-name=org.testcontainers.jdbc.ContainerDatabaseDriver",
        "spring.datasource.password=test",
        "spring.cloud.config.enabled=false",
        "spring.config.import=",
        "eureka.client.enabled=false",
        "spring.cloud.discovery.enabled=false",
        "spring.kafka.bootstrap-servers=localhost:1",
        "spring.kafka.listener.auto-startup=false",
        "VOUCHER_SECRET=context-test-voucher-secret-0123456789abcdef",
        "waylo.voucher.secret=context-test-voucher-secret-0123456789abcdef"
})
@Testcontainers
class ApplicationContextStartTest {

    @MockitoBean com.waylo.packagebookingservice.client.CarRentalPickupClient carRentalPickupClient;
    @MockitoBean com.waylo.packagebookingservice.client.AuthOrganizationClient authOrganizationClient;
    @MockitoBean com.waylo.packagebookingservice.client.PaymentServiceFeeClient paymentServiceFeeClient;
    @MockitoBean com.waylo.packagebookingservice.client.FlightServiceClient flightServiceClient;
    @MockitoBean com.waylo.packagebookingservice.client.LoyaltyClient loyaltyClient;
    @MockitoBean com.waylo.packagebookingservice.client.PaymentShareClient paymentShareClient;
    @MockitoBean com.waylo.packagebookingservice.client.PaymentEscrowClient paymentEscrowClient;
    @MockitoBean com.waylo.packagebookingservice.client.PricingClient pricingClient;
    @MockitoBean com.waylo.packagebookingservice.client.AuthAccessClient authAccessClient;
    @MockitoBean com.waylo.packagebookingservice.client.FlightHoldClient flightHoldClient;
    @MockitoBean com.waylo.packagebookingservice.client.CarHoldClient carHoldClient;
    @MockitoBean com.waylo.packagebookingservice.client.CrmClient crmClient;
    @MockitoBean com.waylo.packagebookingservice.client.HotelServiceClient hotelServiceClient;
    @MockitoBean com.waylo.packagebookingservice.client.HotelHoldClient hotelHoldClient;
    @MockitoBean com.waylo.packagebookingservice.client.BusBoardingClient busBoardingClient;
    @MockitoBean com.waylo.packagebookingservice.client.BusHoldClient busHoldClient;
    @MockitoBean com.waylo.packagebookingservice.client.CheckinClient checkinClient;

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
