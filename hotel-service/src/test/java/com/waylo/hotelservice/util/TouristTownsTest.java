package com.waylo.hotelservice.util;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class TouristTownsTest {

    @Test
    void townMapsToProvince() {
        assertThat(TouristTowns.provinceOfTown("Bodrum")).isEqualTo("Muğla");
        assertThat(TouristTowns.provinceOfTown("GOREME")).isEqualTo("Nevşehir");
        assertThat(TouristTowns.provinceOfTown("Kusadasi")).isEqualTo("Aydın");
        assertThat(TouristTowns.provinceOfTown("Uludağ")).isEqualTo("Bursa");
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
