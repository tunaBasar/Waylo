package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;

import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;

/** D67-D71: the platform defaults of application.yml (flight/car 24 h, bus 12 h) and an override. */
class CancellationDefaultsTest {

    private static Properties yml() {
        YamlPropertiesFactoryBean f = new YamlPropertiesFactoryBean();
        f.setResources(new ClassPathResource("application.yml"));
        return f.getObject();
    }

    private static CancellationPolicyResolver resolverFrom(Properties p) {
        return new CancellationPolicyResolver(
                p.getProperty("waylo.cancellation.car.policy", ""), p.getProperty("waylo.cancellation.car.free-hours-before", ""),
                p.getProperty("waylo.cancellation.bus.policy", ""), p.getProperty("waylo.cancellation.bus.free-hours-before", ""),
                p.getProperty("waylo.cancellation.flight.policy", ""), p.getProperty("waylo.cancellation.flight.free-hours-before", ""));
    }

    private static OrderItem applied(CancellationPolicyResolver r, OrderItemVertical v) {
        OrderItem item = new OrderItem();
        item.setVertical(v);
        r.applyConfigured(item);
        return item;
    }

    @Test
    void shippedDefaults_flightAndCar24Hours_bus12Hours() {
        CancellationPolicyResolver r = resolverFrom(yml());
        for (OrderItemVertical v : new OrderItemVertical[]{OrderItemVertical.FLIGHT, OrderItemVertical.CAR}) {
            OrderItem i = applied(r, v);
            assertThat(i.getCancellationPolicy()).as(v.name()).isEqualTo("FREE_UNTIL");
            assertThat(i.getCancelFreeHoursBefore()).as(v.name()).isEqualTo(24);
        }
        OrderItem bus = applied(r, OrderItemVertical.BUS);
        assertThat(bus.getCancellationPolicy()).isEqualTo("FREE_UNTIL");
        assertThat(bus.getCancelFreeHoursBefore()).isEqualTo(12);
    }

    @Test
    void hotelIsNotTouchedByTheDefaults() {
        OrderItem untouched = new OrderItem();
        untouched.setVertical(OrderItemVertical.HOTEL);
        OrderItem hotel = applied(resolverFrom(yml()), OrderItemVertical.HOTEL);
        // the entity default (FREE_CANCELLATION) is neither replaced nor given hours by the platform defaults
        assertThat(hotel.getCancellationPolicy()).isEqualTo(untouched.getCancellationPolicy());
        assertThat(hotel.getCancelFreeHoursBefore()).isEqualTo(untouched.getCancelFreeHoursBefore());
    }

    @Test
    void environmentOverrideWins() {
        // WAYLO_CANCELLATION_FLIGHT_POLICY=NON_REFUNDABLE, WAYLO_CANCELLATION_BUS_FREE_HOURS_BEFORE=6 arrive as these property values
        CancellationPolicyResolver r = new CancellationPolicyResolver("FREE_UNTIL", "48", "FREE_UNTIL", "6", "NON_REFUNDABLE", "");
        assertThat(applied(r, OrderItemVertical.FLIGHT).getCancellationPolicy()).isEqualTo("NON_REFUNDABLE");
        assertThat(applied(r, OrderItemVertical.FLIGHT).getCancelFreeHoursBefore()).isNull();
        assertThat(applied(r, OrderItemVertical.CAR).getCancelFreeHoursBefore()).isEqualTo(48);
        assertThat(applied(r, OrderItemVertical.BUS).getCancelFreeHoursBefore()).isEqualTo(6);
    }
}
