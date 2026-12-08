package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.ServiceFee;
import com.waylo.pricingservice.domain.ServiceFeeChange;
import com.waylo.pricingservice.exception.BusinessRuleException;
import com.waylo.pricingservice.repository.ServiceFeeChangeRepository;
import com.waylo.pricingservice.repository.ServiceFeeRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** FLIGHT-AGENT-CONTRACT.md section 1.1: fee per passenger per leg, on/off, audited. */
class ServiceFeeServiceTest {

    private final ServiceFeeRepository fees = mock(ServiceFeeRepository.class);
    private final ServiceFeeChangeRepository changes = mock(ServiceFeeChangeRepository.class);
    private final ServiceFeeService service = new ServiceFeeService(fees, changes,
            Clock.fixed(Instant.parse("2026-12-08T10:00:00Z"), ZoneOffset.UTC));

    private ServiceFee row(String amount, boolean enabled) {
        ServiceFee f = new ServiceFee();
        f.setVertical("FLIGHT");
        f.setAmount(new BigDecimal(amount));
        f.setEnabled(enabled);
        return f;
    }

    @Test
    void effectiveFeeIsTheAmountWhenOnAndZeroWhenOff() {
        when(fees.findById("FLIGHT")).thenReturn(Optional.of(row("49.00", true)));
        assertThat(service.get("FLIGHT").effective()).isEqualByComparingTo("49.00");
        when(fees.findById("FLIGHT")).thenReturn(Optional.of(row("49.00", false)));
        assertThat(service.get("FLIGHT").effective()).isEqualByComparingTo("0");
    }

    @Test
    void updateIsAudited() {
        when(fees.findById("FLIGHT")).thenReturn(Optional.of(row("49.00", true)));
        var f = service.update("FLIGHT", new BigDecimal("59.90"), true, "admin-1");
        assertThat(f.amount()).isEqualByComparingTo("59.90");
        ArgumentCaptor<ServiceFeeChange> c = ArgumentCaptor.forClass(ServiceFeeChange.class);
        verify(changes).save(c.capture());
        assertThat(c.getValue().getOldAmount()).isEqualByComparingTo("49.00");
        assertThat(c.getValue().getNewAmount()).isEqualByComparingTo("59.90");
        assertThat(c.getValue().getChangedBy()).isEqualTo("admin-1");
    }

    @Test
    void rejectsNegativeTooPreciseAndOtherVerticals() {
        assertThatThrownBy(() -> service.update("FLIGHT", new BigDecimal("-1"), true, "a")).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.update("FLIGHT", new BigDecimal("1.001"), true, "a")).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.get("BUS")).isInstanceOf(BusinessRuleException.class);
        verify(changes, never()).save(any());
    }
}
