package com.waylo.flightseatinventoryservice.supplier;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class PlaceAliasesTest {

    @Test
    void regionsAnswerTheirAirportsWithTheReason() {
        var hits = PlaceAliases.hits("Kapadokya", false);
        assertThat(hits).hasSize(1);
        assertThat(hits.get(0).airports()).containsExactly("NAV", "ASR");
        assertThat(hits.get(0).cities()).containsExactly("Nevşehir", "Kayseri");
        assertThat(hits.get(0).reason()).isEqualTo("Kapadokya için en yakın: Nevşehir, Kayseri");
        assertThat(PlaceAliases.hits("cappadocia", true).get(0).reason()).isEqualTo("Nearest to Cappadocia: Nevsehir, Kayseri");
        assertThat(PlaceAliases.hits("Kaş", false).get(0).airports()).containsExactly("DLM", "AYT");
        assertThat(PlaceAliases.hits("Ephesus", false).get(0).airports()).containsExactly("ADB");
        assertThat(PlaceAliases.hits("Alanya", false).get(0).airports()).containsExactly("GZP", "AYT");
    }

    @Test
    void foreignCitiesByTurkishAndLocalNames() {
        for (String q : new String[] {"Köln", "koln", "KÖLN", "Cologne", "Koeln"}) {
            assertThat(PlaceAliases.find(q)).as(q).singleElement().satisfies(a -> assertThat(a.iatas()).containsExactly("CGN"));
        }
        assertThat(PlaceAliases.find("München").get(0).iatas()).containsExactly("MUC");
        assertThat(PlaceAliases.find("Wien").get(0).iatas()).containsExactly("VIE");
        assertThat(PlaceAliases.find("Lefkoşa").get(0).iatas()).containsExactly("ECN");
        assertThat(PlaceAliases.find("Kol")).extracting(PlaceAliases.Alias::labelTr).contains("Köln");
        assertThat(PlaceAliases.find("x")).isEmpty();
        assertThat(PlaceAliases.airport("CGN").name(false)).isEqualTo("Köln Bonn Havalimanı");
        assertThat(PlaceAliases.airport("CGN").name(true)).isEqualTo("Cologne Bonn Airport");
    }

    @Test
    void cityAliasesHaveNoReason() {
        assertThat(PlaceAliases.hits("Bodrum", false).get(0).reason()).isNull();
    }
}
