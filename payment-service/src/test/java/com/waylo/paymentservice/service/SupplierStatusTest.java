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
            assertThatThrownBy(() -> status.requireActive(order(v, bad))).isInstanceOf(BusinessRuleException.class)
                    .hasMessageContaining("satış yapamıyor");
        }
        assertThatCode(() -> status.requireActive(order("FLIGHT", bad))).doesNotThrowAnyException();
        verify(auth, times(1)).activeOrganizationIds(); // cached
    }

    @Test
    void unsuspendComesBackWithin30s() {
        when(auth.activeOrganizationIds()).thenReturn(List.of(good), List.of(good, bad));
        assertThatThrownBy(() -> status.requireActive(order("HOTEL", bad))).isInstanceOf(BusinessRuleException.class);
        now.set(now.get().plusSeconds(31));
        assertThatCode(() -> status.requireActive(order("HOTEL", bad))).doesNotThrowAnyException();
    }

    @Test
    void authDown_lastAnswerForAMinute_thenFailClosed() {
        when(auth.activeOrganizationIds()).thenReturn(List.of(good)).thenThrow(new RuntimeException("down"));
        status.requireActive(order("HOTEL", good));
        now.set(now.get().plusSeconds(45));
        assertThatCode(() -> status.requireActive(order("HOTEL", good))).doesNotThrowAnyException();
        now.set(now.get().plusSeconds(20));
        assertThatThrownBy(() -> status.requireActive(order("HOTEL", good))).isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("doğrulanamıyor");
    }
}
