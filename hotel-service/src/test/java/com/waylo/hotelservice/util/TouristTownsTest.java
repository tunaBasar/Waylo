package com.waylo.hotelservice.util;

import org.junit.jupiter.api.Test;

import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class TouristTownsTest {

    @Test
    void townMapsToProvince() {
        assertThat(TouristTowns.provinceOfTown("Bodrum")).isEqualTo("Muğla");
        assertThat(TouristTowns.provinceOfTown("GOREME")).isEqualTo("Nevşehir");
        assertThat(TouristTowns.provinceOfTown("Kusadasi")).isEqualTo("Aydın");
        assertThat(TouristTowns.provinceOfTown("Uludağ")).isEqualTo("Bursa");
    }

    /** Copy of the codes seeded by flight-service V4__turkish_airports.sql. */
    private static final Set<String> V4_CODES = Set.of("ADB", "ADF", "AJI", "AOE", "ASR", "AYT", "BAL", "BGG",
            "BJV", "BZI", "CKZ", "COV", "DIY", "DLM", "DNZ", "EDO", "ERC", "ERZ", "ESB", "EZS", "GKD", "GNY",
            "GZP", "GZT", "HTY", "IGD", "ISE", "IST", "KCM", "KCO", "KFS", "KSY", "KYA", "KZR", "MLX", "MQM",
            "MSR", "MZH", "NAV", "NKT", "OGU", "ONQ", "RZV", "SAW", "SIC", "SXZ", "SZF", "TEQ", "TJK", "TZX",
            "USQ", "VAN", "VAS", "YEI", "YKO");

    @Test
    void airportListsAreOrderedAndExistInV4() {
        assertThat(TouristTowns.airportsOfTown("Kuşadası")).containsExactly("ADB", "BJV");
        assertThat(TouristTowns.airportsOfTown("Kusadasi")).containsExactly("ADB", "BJV");
        assertThat(TouristTowns.airportsOfTown("Didim")).containsExactly("BJV", "ADB");
        assertThat(TouristTowns.airportsOfTown("Kaş")).containsExactly("DLM", "AYT");
        assertThat(TouristTowns.airportsOfTown("Kalkan")).containsExactly("DLM", "AYT");
        for (String town : new String[]{"Göreme", "Ürgüp", "Uçhisar", "Avanos", "Ortahisar", "Mustafapaşa"}) {
            assertThat(TouristTowns.airportsOfTown(town)).containsExactly("NAV", "ASR");
        }
        assertThat(TouristTowns.airportsOfTown("Amasra")).containsExactly("ONQ");
        assertThat(TouristTowns.airportsOfTown("Sapanca")).containsExactly("SAW", "KCO");
        for (String town : new String[]{"Kuşadası", "Didim", "Kaş", "Kalkan", "Göreme", "Ürgüp", "Uçhisar",
                "Avanos", "Ortahisar", "Mustafapaşa", "Amasra", "Sapanca"}) {
            assertThat(V4_CODES).containsAll(TouristTowns.airportsOfTown(town));
        }
    }

    @Test
    void townsWithoutListHaveNone() {
        for (String town : new String[]{"Abant", "Bodrum", "Alanya", "Fethiye", "Çeşme", "Pamukkale", "Uzungöl",
                "Ayder", "Ayvalık", "Uludağ", "Atlantis"}) {
            assertThat(TouristTowns.airportsOfTown(town)).isEmpty();
        }
        assertThat(TouristTowns.airportsOfTown(null)).isEmpty();
    }

    @Test
    void unknownAndExcludedTownsHaveNoProvince() {
        assertThat(TouristTowns.provinceOfTown("Kemer")).isNull();
        assertThat(TouristTowns.provinceOfTown("Akçay")).isNull();
        assertThat(TouristTowns.provinceOfTown("Atlantis")).isNull();
        assertThat(TouristTowns.provinceOfTown(null)).isNull();
    }

    @Test
    void provinceQueryFindsItsTowns() {
        assertThat(TouristTowns.matchesArea("Bodrum", "Muğla")).isTrue();
        assertThat(TouristTowns.matchesArea("Bodrum", "mugla")).isTrue();
        assertThat(TouristTowns.matchesArea("Muğla", "Muğla")).isTrue();
        assertThat(TouristTowns.matchesArea("Göreme", "Nevsehir")).isTrue();
        assertThat(TouristTowns.matchesArea("Bodrum", "Antalya")).isFalse();
    }

    @Test
    void regionAliasFindsNevsehirAndItsTowns() {
        for (String alias : new String[]{"Kapadokya", "kapadokya", "Cappadocia", "CAPPADOCIA"}) {
            assertThat(TouristTowns.matchesArea("Nevşehir", alias)).isTrue();
            assertThat(TouristTowns.matchesArea("Ürgüp", alias)).isTrue();
            assertThat(TouristTowns.matchesArea("Bodrum", alias)).isFalse();
        }
        assertThat(TouristTowns.isRegionAlias("Kapadokya")).isTrue();
        assertThat(TouristTowns.regionDisplayNames()).contains("Kapadokya");
    }

    @Test
    void neverMatchesTheOtherWayRound() {
        assertThat(TouristTowns.matchesArea("Muğla", "Bodrum")).isFalse();
        assertThat(TouristTowns.matchesArea("Nevşehir", "Göreme")).isFalse();
        assertThat(TouristTowns.matchesArea("Muğla", "Kapadokya")).isFalse();
    }

    @Test
    void exactFoldedAndBlankQueries() {
        assertThat(TouristTowns.matchesArea("Bodrum", "bodrum")).isTrue();
        assertThat(TouristTowns.matchesArea("Paris", "Paris")).isTrue();
        assertThat(TouristTowns.matchesArea("Paris", "Muğla")).isFalse();
        assertThat(TouristTowns.matchesArea("Paris", null)).isTrue();
        assertThat(TouristTowns.matchesArea(null, "  ")).isTrue();
        assertThat(TouristTowns.matchesArea(null, "Muğla")).isFalse();
    }
}
