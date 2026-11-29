package com.waylo.hotelservice.service;

import com.waylo.hotelservice.dto.CitySuggestion;
import com.waylo.hotelservice.dto.HotelResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class HotelCityServiceTest {

    private final HotelService hotelService = mock(HotelService.class);
    private HotelCityService service;
    private List<HotelResponse> hotels;

    private static HotelResponse hotel(String city, String country) {
        return new HotelResponse(UUID.randomUUID(), UUID.randomUUID(), "H", city, country, "addr", 4, "d",
                BigDecimal.ONE, BigDecimal.ONE, true, 0, null, null);
    }

    @BeforeEach
    void setUp() {
        service = new HotelCityService(hotelService);
        hotels = new ArrayList<>(List.of(
                hotel("Istanbul", "Turkiye"), hotel("İstanbul", "Türkiye"), hotel("İstanbul", "Türkiye"),
                hotel("Ankara", "Türkiye"),
                hotel("Antalya", "Türkiye"), hotel("antalya", "Türkiye"),
                hotel("Muğla", "Türkiye"), hotel("Fethiye Muğla", "Türkiye"),
                hotel(null, "Türkiye"), hotel("  ", "Türkiye")));
        when(hotelService.search(null, null, null)).thenReturn(hotels);
    }

    private List<String> cities(String q, Integer limit) {
        return service.suggest(q, limit).stream().map(CitySuggestion::city).toList();
    }

    @Test
    void groupsByFoldedKeyAndPicksMostFrequentSpelling() {
        List<CitySuggestion> all = service.suggest(null, null);
        CitySuggestion ist = all.stream().filter(c -> c.city().contains("stanbul")).findFirst().orElseThrow();
        assertThat(ist.city()).isEqualTo("İstanbul");
        assertThat(ist.country()).isEqualTo("Türkiye");
        assertThat(ist.hotelCount()).isEqualTo(3);
        assertThat(all.stream().filter(c -> c.city().toLowerCase().contains("stanbul")).count()).isEqualTo(1);
    }

    @Test
    void spellingTieGoesToTurkishCharactersThenAlphabetical() {
        assertThat(HotelCityService.mostFrequent(List.of("Izmir", "İzmir"))).isEqualTo("İzmir");
        assertThat(HotelCityService.mostFrequent(List.of("Bursa", "Adana"))).isEqualTo("Adana");
        assertThat(HotelCityService.mostFrequent(List.of("Antalya", "antalya"))).isEqualTo("Antalya");
    }

    @Test
    void blankQueryOrdersByHotelCountThenName() {
        assertThat(cities("  ", null)).containsExactly("İstanbul", "Antalya", "Ankara", "Fethiye Muğla", "Muğla");
    }

    @Test
    void blankCitiesAreIgnored() {
        assertThat(cities(null, 50)).hasSize(5);
    }

    @Test
    void queryRanksExactPrefixWordPrefixContains() {
        assertThat(cities("an", null)).containsExactly("Ankara", "Antalya");
        assertThat(cities("mugla", null)).containsExactly("Muğla", "Fethiye Muğla");
        assertThat(cities("tanb", null)).containsExactly("İstanbul");
        assertThat(cities("ISTANBUL", null)).containsExactly("İstanbul");
    }

    @Test
    void twoCharQueryDoesNotUseContains() {
        assertThat(cities("ka", null)).isEmpty();
    }

    @Test
    void limitDefaultsAndClamps() {
        assertThat(cities(null, 2)).hasSize(2);
        assertThat(cities(null, 0)).hasSize(1);
        assertThat(cities(null, -3)).hasSize(1);
        List<HotelResponse> many = new ArrayList<>();
        for (int i = 0; i < 60; i++) {
            many.add(hotel("Sehir" + i, "Türkiye"));
        }
        when(hotelService.search(null, null, null)).thenReturn(many);
        assertThat(service.suggest(null, null)).hasSize(10);
        assertThat(service.suggest(null, 1000)).hasSize(50);
    }
}
