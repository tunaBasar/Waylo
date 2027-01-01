package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.BusBoardingClient;
import com.waylo.packagebookingservice.client.BusHoldClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

/** y10-3: the plate only from 24 hours before the departure, read at most once a minute, silent when unknown. */
class BusPlateServiceTest {

    private final OrderRepository orders = mock(OrderRepository.class);
    private final OrderItemRepository items = mock(OrderItemRepository.class);
    private final BusBoardingClient bus = mock(BusBoardingClient.class);
    private final UUID customer = UUID.randomUUID();
    private final Order order = new Order();
    private final OrderItem item = new OrderItem();

    private BusPlateService at(String now) {
        order.setId(UUID.randomUUID());
        order.setCustomerId(customer);
        item.setId(UUID.randomUUID());
        item.setOrderId(order.getId());
        item.setVertical(OrderItemVertical.BUS);
        item.setFulfillmentRef(UUID.randomUUID());
        item.setPickupAt(LocalDateTime.parse("2027-01-15T08:00:00")); // Istanbul wall clock
        when(orders.findById(order.getId())).thenReturn(Optional.of(order));
        when(items.findByOrderId(order.getId())).thenReturn(List.of(item));
        when(bus.plate(item.getFulfillmentRef())).thenReturn(new BusHoldClient.Envelope<>(true,
                new BusBoardingClient.PlateDto(item.getFulfillmentRef(), "34 ABC 123"), null));
        return new BusPlateService(orders, items, bus, Clock.fixed(Instant.parse(now), ZoneOffset.UTC));
    }

    @Test
    void notShownEarlierThan24HoursBeforeTheDeparture() {
        assertThat(at("2027-01-14T04:59:00Z").forCustomer(customer, order.getId())).isEmpty(); // 07:59 Istanbul the day before
        verifyNoInteractions(bus);
    }

    @Test
    void shownFrom24HoursBeforeAndReadOncePerMinute() {
        BusPlateService s = at("2027-01-14T05:00:00Z");
        assertThat(s.forCustomer(customer, order.getId())).extracting(BusPlateService.BusPlate::plate).containsExactly("34 ABC 123");
        s.forCustomer(customer, order.getId());
        verify(bus, times(1)).plate(item.getFulfillmentRef());
    }

    @Test
    void unknownPlateOrBusServiceDownSaysNothing() {
        BusPlateService s = at("2027-01-15T04:00:00Z");
        when(bus.plate(item.getFulfillmentRef())).thenThrow(new RuntimeException("down"));
        assertThat(s.forCustomer(customer, order.getId())).isEmpty();
    }
}
