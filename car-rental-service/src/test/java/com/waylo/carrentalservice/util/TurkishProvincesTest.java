package com.waylo.carrentalservice.util;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class TurkishProvincesTest {

    @Test
    void hasEightyOneDistinctProvinces() {
        assertThat(TurkishProvinces.NAMES).hasSize(81).doesNotHaveDuplicates();
    }

    @Test
    void asciiAndCaseVariantsGetTurkishSpelling() {
        assertThat(TurkishProvinces.canonical("Istanbul")).isEqualTo("İstanbul");
        assertThat(TurkishProvinces.canonical("ISTANBUL")).isEqualTo("İstanbul");
        assertThat(TurkishProvinces.canonical(" istanbul ")).isEqualTo("İstanbul");
        assertThat(TurkishProvinces.canonical("Sanliurfa")).isEqualTo("Şanlıurfa");
        assertThat(TurkishProvinces.canonical("Nevsehir")).isEqualTo("Nevşehir");
        assertThat(TurkishProvinces.canonical("Mugla")).isEqualTo("Muğla");
    }

    @Test
    void alreadyTurkishStaysTurkish() {
        assertThat(TurkishProvinces.canonical("İzmir")).isEqualTo("İzmir");
        assertThat(TurkishProvinces.canonical("Izmir")).isEqualTo("İzmir");
    }

    @Test
    void districtsAndForeignCitiesStayAsTyped() {
        assertThat(TurkishProvinces.canonical("Bodrum")).isEqualTo("Bodrum");
        assertThat(TurkishProvinces.canonical("Göreme")).isEqualTo("Göreme");
        assertThat(TurkishProvinces.canonical("Kapadokya")).isEqualTo("Kapadokya");
        assertThat(TurkishProvinces.canonical("Dubai")).isEqualTo("Dubai");
        assertThat(TurkishProvinces.canonical(" Dubai ")).isEqualTo("Dubai");
    }

    @Test
    void blankAndNullAreReturnedAsIs() {
        assertThat(TurkishProvinces.canonical(null)).isNull();
        assertThat(TurkishProvinces.canonical("")).isEmpty();
        assertThat(TurkishProvinces.canonical("  ")).isEqualTo("  ");
    }
}
