package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.config.BusSettings;
import com.waylo.busservice.domain.Terminal;
import com.waylo.busservice.dto.BusDtos.TerminalRequest;
import com.waylo.busservice.dto.BusDtos.TerminalResponse;
import com.waylo.busservice.repository.*;
import org.junit.jupiter.api.Test;

import java.time.Clock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class BusServiceTerminalProvinceTest {

    @Test
    void createTerminalStoresProvinceInTurkishSpelling() {
        TerminalRepository terminals = mock(TerminalRepository.class);
        BusService service = new BusService(mock(AuthGateway.class), Clock.systemUTC(), terminals,
                mock(BusRepository.class), mock(TripRepository.class), mock(TripStopRepository.class),
                mock(TripFareRepository.class), mock(BusDocumentRepository.class), mock(BookingRepository.class),
                mock(TicketRepository.class), new BusSettings(true, 15, 30));
        when(terminals.save(any(Terminal.class))).thenAnswer(inv -> inv.getArgument(0));

        TerminalResponse created = service.createTerminal(new TerminalRequest("Istanbul", "Esenler Otogarı", true));

        assertThat(created.city()).isEqualTo("İstanbul");
    }
}
