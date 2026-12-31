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
import static org.assertj.core.api.Assertions.tuple;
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

    private void only(HotelResponse... list) {
        when(hotelService.search(null, null, null)).thenReturn(List.of(list));
    }

    @Test
    void provinceRowCountsTownHotels() {
        only(hotel("Nevşehir", "Türkiye"), hotel("Göreme", "Türkiye"));
        List<CitySuggestion> rows = service.suggest("nevsehir", null);
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).city()).isEqualTo("Nevşehir");
        assertThat(rows.get(0).hotelCount()).isEqualTo(2);
    }

    @Test
    void extraProvinceRowOnlyWhenOnlyTownsHaveHotels() {
        only(hotel("Bodrum", "Türkiye"));
        List<CitySuggestion> rows = service.suggest("Muğ", null);
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).city()).isEqualTo("Muğla");
        assertThat(rows.get(0).country()).isEqualTo("Türkiye");
        assertThat(rows.get(0).hotelCount()).isEqualTo(1);
        assertThat(cities("Bodrum", null)).containsExactly("Bodrum");
    }

    @Test
    void noExtraRowsWithoutPublicHotelsInTheArea() {
        only(hotel("Ankara", "Türkiye"), hotel("Atlantis", "Türkiye"));
        assertThat(cities("Kap", null)).isEmpty();
        assertThat(cities("Muğ", null)).isEmpty();
        assertThat(cities(null, 50)).containsExactlyInAnyOrder("Ankara", "Atlantis");
    }

    @Test
    void regionRowAppearsWithMostFrequentCountryAndRanksByOwnName() {
        only(hotel("Nevşehir", "Türkiye"), hotel("Göreme", "Türkiye"), hotel("Ürgüp", "Turkey"),
                hotel("Kaş", "Türkiye"));
        List<CitySuggestion> rows = service.suggest("Kap", null);
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).city()).isEqualTo("Kapadokya");
        assertThat(rows.get(0).country()).isEqualTo("Türkiye");
        assertThat(rows.get(0).hotelCount()).isEqualTo(3);
        assertThat(cities("ka", null)).containsExactly("Kapadokya", "Kaş");
    }

    @Test
    void noDuplicateRowsForProvinceWithOwnHotels() {
        only(hotel("Muğla", "Türkiye"), hotel("Bodrum", "Türkiye"));
        List<CitySuggestion> rows = service.suggest("mugla", null);
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).hotelCount()).isEqualTo(2);
    }

    @Test
    void districtWithoutOwnHotelsLeadsToItsProvince_personaFixes96() {
        only(hotel("Antalya", "Türkiye"), hotel("İzmir", "Türkiye"), hotel("Bursa", "Türkiye"));
        List<CitySuggestion> kas = service.suggest("Kaş", null);
        assertThat(kas).extracting(CitySuggestion::city, CitySuggestion::label).containsExactly(tuple("Antalya", "Kaş (Antalya)"));
        assertThat(service.suggest("alacati", null)).extracting(CitySuggestion::label).containsExactly("Alaçatı (İzmir)");
        assertThat(service.suggest("Side", null)).extracting(CitySuggestion::label).containsExactly("Side (Antalya)");
        assertThat(service.suggest("Uludağ", null)).extracting(CitySuggestion::label).containsExactly("Uludağ (Bursa)");
        assertThat(service.suggest("ölüdeniz", null)).isEmpty(); // no hotel in Muğla
    }

    @Test
    void districtRowCountsOnlyTheDistrictsOwnHotels_personaFixes121() {
        only(hotel("Antalya", "Türkiye"), hotel("Antalya", "Türkiye"),
                new HotelResponse(UUID.randomUUID(), UUID.randomUUID(), "Lykia Butik", "Antalya", "Türkiye", "Hükümet Cad. 5, KAŞ", 4, "d",
                        BigDecimal.ONE, BigDecimal.ONE, true, 0, null, null),
                new HotelResponse(UUID.randomUUID(), UUID.randomUUID(), "Kaşıkçı Otel", "Antalya", "Türkiye", "Lara", 4, "d",
                        BigDecimal.ONE, BigDecimal.ONE, true, 0, null, null));
        assertThat(service.suggest("Kaş", null)).extracting(CitySuggestion::label, CitySuggestion::hotelCount)
                .containsExactly(tuple("Kaş (Antalya)", 1));
        // a district without an own hotel keeps its row (9.6 fallback text on the list), with 0 hotels
        assertThat(service.suggest("Side", null)).extracting(CitySuggestion::label, CitySuggestion::hotelCount)
                .containsExactly(tuple("Side (Antalya)", 0));
    }

    @Test
    void regionRowSaysWhereItLeads() {
        only(hotel("Nevşehir", "Türkiye"));
        assertThat(service.suggest("Kapadokya", null)).extracting(CitySuggestion::city, CitySuggestion::label)
                .containsExactly(tuple("Kapadokya", "Kapadokya (Nevşehir)"));
    }
}
