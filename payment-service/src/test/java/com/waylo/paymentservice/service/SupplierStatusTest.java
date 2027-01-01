package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.AuthAccessClient;
import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** ORG-SUSPEND: no money for an item of a suspended company, one minute of cache, then fail closed. */
class SupplierStatusTest {

    AuthAccessClient auth = mock(AuthAccessClient.class);
    AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2027-01-01T08:00:00Z"));
    Clock clock = new Clock() {
        public java.time.ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(java.time.ZoneId z) { return this; }
        public Instant instant() { return now.get(); }
    };
    SupplierStatus status = new SupplierStatus(auth, clock);
    UUID good = UUID.randomUUID(), bad = UUID.randomUUID();

    OrderClient.OrderDto order(String vertical, UUID supplier) {
        return new OrderClient.OrderDto(UUID.randomUUID(), UUID.randomUUID(), "PENDING", "TRY", BigDecimal.TEN,
                List.of(new OrderClient.OrderItemDto(UUID.randomUUID(), vertical, supplier, BigDecimal.TEN, "TRY")));
    }

    @Test
    void suspendedSupplierIsRefused_activePasses_flightNotChecked() {
        when(auth.activeOrganizationIds()).thenReturn(List.of(good));
        for (String v : List.of("HOTEL", "CAR", "BUS", "TOUR")) {
            assertThatCode(() -> status.requireActive(order(v, good))).doesNotThrowAnyException();
        }
        assertThatThrownBy(() -> status.requireActive(order("HOTEL", bad))).isInstanceOf(BusinessRuleException.class)
                .hasMessage("Bu işletme şu an satış yapmıyor, ödeme alınmadı.");
        assertThatCode(() -> status.requireActive(order("FLIGHT", bad))).doesNotThrowAnyException();
        // one cached load for the yeses, one fresh question for the no
        verify(auth, times(2)).activeOrganizationIds();
        // a second no within the same second is not asked again
        assertThatThrownBy(() -> status.requireActive(order("BUS", bad))).isInstanceOf(BusinessRuleException.class);
        verify(auth, times(2)).activeOrganizationIds();
    }

    @Test
    void approvedAfterTheCacheWasFilled_isPaidAtOnce() {
        when(auth.activeOrganizationIds()).thenReturn(List.of(good), List.of(good, bad));
        status.requireActive(order("HOTEL", good)); // cache filled without the new company
        now.set(now.get().plusSeconds(2));
        assertThatCode(() -> status.requireActive(order("BUS", bad))).doesNotThrowAnyException();
    }

    @Test
    void suspendedAfterTheCacheWasFilled_yesAtMost30s() {
        when(auth.activeOrganizationIds()).thenReturn(List.of(good, bad), List.of(good));
        status.requireActive(order("HOTEL", bad));
        now.set(now.get().plusSeconds(20));
        assertThatCode(() -> status.requireActive(order("HOTEL", bad))).doesNotThrowAnyException(); // the cached yes
        now.set(now.get().plusSeconds(11));
        assertThatThrownBy(() -> status.requireActive(order("HOTEL", bad))).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void authDown_lastAnswerForAMinute_thenFailClosed() {
        when(auth.activeOrganizationIds()).thenReturn(List.of(good)).thenThrow(new RuntimeException("down"));
        status.requireActive(order("HOTEL", good));
        now.set(now.get().plusSeconds(45));
        assertThatCode(() -> status.requireActive(order("HOTEL", good))).doesNotThrowAnyException();
        assertThatThrownBy(() -> status.requireActive(order("HOTEL", bad))).isInstanceOf(BusinessRuleException.class); // fresh fails: no
        now.set(now.get().plusSeconds(20));
        assertThatThrownBy(() -> status.requireActive(order("HOTEL", good))).isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("doğrulanamıyor");
    }
}
