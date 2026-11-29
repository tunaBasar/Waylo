package com.waylo.carrentalservice.util;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class PlaceSearchTest {

    @Test
    void foldsTurkishLettersAndCase() {
        assertThat(PlaceSearch.fold("  \u0130stanbul ")).isEqualTo("istanbul");
        assertThat(PlaceSearch.fold("Esenbo\u011Fa")).isEqualTo("esenboga");
        assertThat(PlaceSearch.fold("\u015E\u00FC\u00E7\u00F6 I\u0131")).isEqualTo("suco ii");
        assertThat(PlaceSearch.fold("   ")).isNull();
        assertThat(PlaceSearch.fold(null)).isNull();
    }

    @Test
    void ranksExactPrefixWordPrefixContains() {
        assertThat(PlaceSearch.rank("ankara", "ankara")).isEqualTo(0);
        assertThat(PlaceSearch.rank("an", "ankara")).isEqualTo(1);
        assertThat(PlaceSearch.rank("of", "ankara otogari ofis")).isEqualTo(2);
        assertThat(PlaceSearch.rank("kar", "ankara")).isEqualTo(3);
        assertThat(PlaceSearch.rank("ka", "ankara")).isEqualTo(PlaceSearch.NO_MATCH);
    }

    @Test
    void bestRankUsesAnyField() {
        assertThat(PlaceSearch.bestRank("\u0130st", List.of("Istanbul", "Esenler"))).isEqualTo(1);
        assertThat(PlaceSearch.bestRank("zzz", List.of("Istanbul", "Esenler"))).isEqualTo(PlaceSearch.NO_MATCH);
    }
}
