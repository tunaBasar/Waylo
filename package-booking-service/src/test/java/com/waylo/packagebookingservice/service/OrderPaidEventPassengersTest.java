package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.BusHoldClient;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.event.OrderPaidEvent;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** PERSONA-FIXES 6.4: ORDER_PAID items carry passenger names (never identity numbers), seat, pnr and the cancellation line. */
class OrderPaidEventPassengersTest {

    private static OrderItem busItem(UUID holdId) {
        OrderItem i = new OrderItem();
        i.setVertical(OrderItemVertical.BUS);
        i.setDescription("İstanbul - Ankara");
        i.setFulfillmentRef(holdId);
        i.setPickupAt(LocalDateTime.of(2027, 1, 5, 9, 0));
        i.setUnitAmount(new BigDecimal("500"));
        i.setQuantity(2);
        i.setCurrency("TRY");
        i.setCancellationPolicy("FREE_UNTIL");
        i.setCancelFreeHoursBefore(12);
        return i;
    }

    @Test
    void busPassengersJsonKeepsNameSeatAndDisabledOnly() {
        String json = OrderServiceImpl.busPassengersJson(List.of(
                new BusHoldClient.Passenger(12, " Ada Yılmaz ", "F", "TCKN", "10000000146", "TR", false),
                new BusHoldClient.Passenger(14, "Can Demir", "M", "PASSPORT", "U1234567", "DE", true)));
        assertThat(json).isEqualTo("[{\"name\":\"Ada Yılmaz\",\"seat\":\"12\"},{\"name\":\"Can Demir\",\"seat\":\"14\",\"disabled\":true}]");
        assertThat(json).doesNotContain("10000000146").doesNotContain("U1234567").doesNotContain("TCKN");
    }

    @Test
    void minorBusPassengerCarriesTheGuardianNameNeverThePhone() {
        java.time.LocalDate adult = java.time.LocalDate.of(1990, 1, 1), minor = java.time.LocalDate.of(2010, 6, 1);
        String json = OrderServiceImpl.busPassengersJson(List.of(
                new BusHoldClient.Passenger(7, "Zeynep Kaya", "F", "TCKN", "10000000146", "TR", false, minor, "Ayşe Kaya", "05321112233", null),
                new BusHoldClient.Passenger(3, "Mert Kaya", "M", "TCKN", "10000000078", "TR", false, adult, null, null, null),
                new BusHoldClient.Passenger(4, "Can Kaya", "M", "TCKN", "10000000210", "TR", false, minor, null, "05321112233", 3)));
        assertThat(json).doesNotContain("05321112233");
        OrderItem i = busItem(UUID.randomUUID());
        i.setBusPassengersJson(json);
        assertThat(OrderServiceImpl.eventItem(i).passengers()).containsExactly(
                new OrderPaidEvent.Passenger("Zeynep Kaya", "7", "Ayşe Kaya"),
                new OrderPaidEvent.Passenger("Mert Kaya", "3"),
                new OrderPaidEvent.Passenger("Can Kaya", "4", "Mert Kaya"));
    }

    @Test
    void busEventItemCarriesPassengersPnrAndCancellationLine() {
        UUID hold = UUID.fromString("ab12cd34-0000-4000-8000-000000000001");
        OrderItem i = busItem(hold);
        i.setBusPassengersJson(OrderServiceImpl.busPassengersJson(List.of(
                new BusHoldClient.Passenger(12, "Ada Yılmaz", "F", "TCKN", "10000000146", "TR", false))));

        OrderPaidEvent.Item e = OrderServiceImpl.eventItem(i);

        assertThat(e.passengers()).containsExactly(new OrderPaidEvent.Passenger("Ada Yılmaz", "12"));
        assertThat(e.pnr()).isEqualTo("AB12CD34");
        assertThat(e.cancelRuleText()).isNotBlank();
        assertThat(e.toString()).doesNotContain("10000000146");
    }

    @Test
    void cancellationLineMatchesTheOrderCard() {
        Instant now = Instant.parse("2027-01-01T10:00:00Z");
        OrderItem bus = busItem(UUID.randomUUID()); // free until 12 h before 05.01.2027 09:00 Istanbul
        assertThat(OrderServiceImpl.cancelRuleText(bus, now)).isEqualTo("Kalkıştan 12 saat öncesine, 04.01.2027 21:00 saatine kadar ücretsiz iptal");
        assertThat(OrderServiceImpl.cancelRuleText(bus, Instant.parse("2027-01-05T00:00:00Z")))
                .isEqualTo("İade edilmez (ücretsiz iptal süresi geçti)");
        bus.setCancellationPolicy("NON_REFUNDABLE");
        assertThat(OrderServiceImpl.cancelRuleText(bus, now)).isEqualTo("İade edilmez");

        OrderItem hotel = new OrderItem();
        hotel.setVertical(OrderItemVertical.HOTEL);
        hotel.setCheckIn(java.time.LocalDate.of(2027, 1, 5));
        hotel.setCancellationPolicy("FREE_UNTIL");
        hotel.setCancelFreeHoursBefore(48); // 03.01.2027 00:00 = end of 02.01.2027
        assertThat(OrderServiceImpl.cancelRuleText(hotel, now)).isEqualTo("02.01.2027 gün sonuna kadar ücretsiz iptal");
    }

    @Test
    void testModeIsFalseForLiveDuffelAndNullForInternal() {
        OrderItem duffel = new OrderItem();
        duffel.setVertical(OrderItemVertical.FLIGHT);
        duffel.setSupplier("DUFFEL");
        duffel.setPnr("XY7Z9Q");
        duffel.setUnitAmount(new BigDecimal("1000"));
        duffel.setQuantity(1);
        duffel.setCurrency("TRY");
        OrderPaidEvent.Item live = OrderServiceImpl.eventItem(duffel);
        assertThat(live.testMode()).isFalse();
        assertThat(live.pnr()).isEqualTo("XY7Z9Q");

        OrderItem internal = new OrderItem();
        internal.setVertical(OrderItemVertical.FLIGHT);
        internal.setPnr("ABC123");
        internal.setUnitAmount(new BigDecimal("1000"));
        internal.setQuantity(1);
        internal.setCurrency("TRY");
        assertThat(OrderServiceImpl.eventItem(internal).testMode()).isNull();
    }

    @Test
    void hotelLeadGuestNameWithoutIdentity() {
        OrderItem hotel = new OrderItem();
        hotel.setVertical(OrderItemVertical.HOTEL);
        hotel.setPassengerFirstName("Ada");
        hotel.setPassengerLastName("Yılmaz");
        hotel.setPassengerIdentityNumber("10000000146");
        assertThat(OrderServiceImpl.mailPassengers(hotel)).containsExactly(new OrderPaidEvent.Passenger("Ada Yılmaz", null));
        assertThat(OrderServiceImpl.bookingCode(hotel)).isNull();
    }
}
