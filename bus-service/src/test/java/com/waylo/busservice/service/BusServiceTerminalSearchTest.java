package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.config.BusSettings;
import com.waylo.busservice.domain.Terminal;
import com.waylo.busservice.dto.BusDtos.TerminalResponse;
import com.waylo.busservice.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class BusServiceTerminalSearchTest {

    private final TerminalRepository terminals = mock(TerminalRepository.class);
    private BusService service;

    @BeforeEach
    void setUp() {
        service = new BusService(mock(AuthGateway.class), Clock.systemUTC(), terminals, mock(BusRepository.class),
                mock(TripRepository.class), mock(TripStopRepository.class), mock(TripFareRepository.class),
                mock(BusDocumentRepository.class), mock(BookingRepository.class), mock(TicketRepository.class),
                new BusSettings(true, 15, 30));
        when(terminals.findByActiveTrueOrderByCityAscNameAsc()).thenReturn(List.of(
                t("Ankara", "AŞTİ"), t("Ankara", "Esenboğa Terminali"), t("İstanbul", "Esenler Otogarı"),
                t("İstanbul", "Alibeyköy"), t("İzmir", "Işıkkent")));
    }

    private Terminal t(String city, String name) {
        Terminal x = new Terminal();
        x.id = UUID.randomUUID();
        x.city = city;
        x.name = name;
        return x;
    }

    @Test
    void blankQueryReturnsAllActiveInOriginalOrder() {
        assertThat(service.searchTerminals(null, 1)).hasSize(5);
        List<TerminalResponse> all = service.searchTerminals("  ", null);
        assertThat(all).extracting(TerminalResponse::name).containsExactly(
                "AŞTİ", "Esenboğa Terminali", "Esenler Otogarı", "Alibeyköy", "Işıkkent");
    }

    @Test
    void turkishPrefixFindsCity() {
        assertThat(service.searchTerminals("İst", null)).extracting(TerminalResponse::city)
                .containsOnly("İstanbul").hasSize(2);
        assertThat(service.searchTerminals("istanbul", null)).hasSize(2);
    }

    @Test
    void asciiQueryFindsTurkishName() {
        assertThat(service.searchTerminals("esenboga", null)).extracting(TerminalResponse::name)
                .containsExactly("Esenboğa Terminali");
        assertThat(service.searchTerminals("asti", null)).extracting(TerminalResponse::name).containsExactly("AŞTİ");
    }

    @Test
    void ordersByRankThenCityThenName() {
        assertThat(service.searchTerminals("es", null)).extracting(TerminalResponse::name)
                .containsExactly("Esenboğa Terminali", "Esenler Otogarı");
        assertThat(service.searchTerminals("ter", null)).extracting(TerminalResponse::name)
                .containsExactly("Esenboğa Terminali");
    }

    @Test
    void limitIsClamped() {
        List<Terminal> many = new ArrayList<>();
        for (int i = 0; i < 60; i++) many.add(t("Adana", "Terminal " + String.format("%02d", i)));
        when(terminals.findByActiveTrueOrderByCityAscNameAsc()).thenReturn(many);
        assertThat(service.searchTerminals("ad", null)).hasSize(20);
        assertThat(service.searchTerminals("ad", 0)).hasSize(1);
        assertThat(service.searchTerminals("ad", -5)).hasSize(1);
        assertThat(service.searchTerminals("ad", 1000)).hasSize(50);
        assertThat(service.searchTerminals("ad", 7)).hasSize(7);
    }
}
