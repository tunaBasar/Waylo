package com.waylo.packagebookingservice.tour;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** TOUR-TRUST-CONTRACT 6 (y7): "Kapadokya" and "Nevşehir" find and suggest a tour whose places are Göreme and Uçhisar. */
class TourSearchRegionsTest {

    private static Tour tour(String title, String places) {
        Tour t = new Tour();
        t.id = UUID.randomUUID();
        t.title = title;
        t.placesJson = places;
        t.departureCity = "İzmir";
        return t;
    }

    @Test
    void regionsFromPlacesAndTheTitle() {
        Tour t = tour("Vadiler ve balonlar", "[\"Göreme\",\"Uçhisar\"]");
        assertThat(TourSearch.regionsOf(t)).containsExactly("Kapadokya", "Nevşehir");
        assertThat(TourSearch.matchesTo(t, TourService.fold("Kapadokya"))).isTrue();
        assertThat(TourSearch.matchesTo(t, TourService.fold("nevsehir"))).isTrue();
        assertThat(TourSearch.matchesTo(t, TourService.fold("Likya"))).isFalse();
        // the departure city is no region of the tour; a title word only counts with the region's own name
        assertThat(TourSearch.regionsOf(tour("Kasım fırsatı İzmir'den", "[]"))).isEmpty();
        assertThat(TourSearch.regionsOf(tour("Kapadokya turu", "[]"))).contains("Kapadokya");
    }

    @Test
    void theSuggestionListNamesTheRegions() {
        TourDeparture d = new TourDeparture();
        List<TourSearch.Place> places = TourSearch.places(List.of(new TourSearch.Candidate(
                tour("Vadiler", "[\"Göreme\"]"), List.of(d))));
        assertThat(places).extracting(TourSearch.Place::name).contains("Göreme", "Kapadokya", "Nevşehir", "İzmir");
    }

    @Test
    void aDateRangeKeepsToursThatStartAndEndInsideIt() {
        Tour t = tour("Kapadokya", "[]");
        t.days = 4;
        TourDeparture d = new TourDeparture();
        d.startDate = java.time.LocalDate.of(2027, 2, 8);
        java.util.function.Function<String, Integer> hits = to -> TourSearch.search(List.of(new TourSearch.Candidate(t, List.of(d))),
                TourSearch.Query.of(null, null, "2027-02-08", to, null, null, null, null)).size();
        assertThat(hits.apply("2027-02-11")).isEqualTo(1); // 8, 9, 10, 11 February
        assertThat(hits.apply("2027-02-10")).isZero();     // would end after the last free day
    }
}
