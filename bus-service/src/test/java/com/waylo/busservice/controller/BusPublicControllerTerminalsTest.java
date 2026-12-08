package com.waylo.busservice.controller;

import com.waylo.busservice.service.SalesGate;
import com.waylo.busservice.dto.ApiResponse;
import com.waylo.busservice.dto.BusDtos.TerminalResponse;
import com.waylo.busservice.service.BusService;
import com.waylo.busservice.service.HoldService;
import com.waylo.busservice.service.OfferService;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class BusPublicControllerTerminalsTest {

    private final BusService service = mock(BusService.class);
    private final TerminalResponse ankara = new TerminalResponse(UUID.randomUUID(), "Ankara", "AŞTİ", true);

    private BusPublicController controller(boolean salesEnabled) {
        SalesGate gate = mock(SalesGate.class);
        when(gate.open()).thenReturn(salesEnabled);
        return new BusPublicController(mock(OfferService.class), mock(HoldService.class), service, gate);
    }

    @Test
    void passesQueryAndLimitToService() {
        when(service.searchTerminals("an", 5)).thenReturn(List.of(ankara));
        ApiResponse<List<TerminalResponse>> res = controller(true).terminals("an", 5);
        assertThat(res.data()).containsExactly(ankara);
    }

    @Test
    void noQueryReturnsAllActive() {
        when(service.searchTerminals(null, null)).thenReturn(List.of(ankara));
        assertThat(controller(true).terminals(null, null).data()).containsExactly(ankara);
    }

    @Test
    void salesGateReturnsEmptyList() {
        assertThat(controller(false).terminals("an", null).data()).isEmpty();
        verifyNoInteractions(service);
    }
}
