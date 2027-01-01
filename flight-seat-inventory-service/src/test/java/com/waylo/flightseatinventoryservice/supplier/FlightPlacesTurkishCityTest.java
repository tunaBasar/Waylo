package com.waylo.flightseatinventoryservice.supplier;

import com.waylo.flightseatinventoryservice.client.AirportClient;
import com.waylo.flightseatinventoryservice.client.AirportClient.AirportDetail;
import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.supplier.FlightPlacesService.Place;
import com.waylo.flightseatinventoryservice.supplier.duffel.DuffelClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.time.Clock;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/** GET /api/flight-places: Duffel's English names of Turkish cities become the Turkish names of our airport list. */
class FlightPlacesTurkishCityTest {

    AirportClient airports = mock(AirportClient.class);
    DuffelClient duffel = mock(DuffelClient.class);
    FlightPlacesService service;

    static final AirportDetail IST = new AirportDetail("IST", "İstanbul Havalimanı", "İstanbul", "Türkiye");
    static final AirportDetail SAW = new AirportDetail("SAW", "Sabiha Gökçen Havalimanı", "İstanbul", "Türkiye");
    static final AirportDetail ADB = new AirportDetail("ADB", "İzmir Adnan Menderes Havalimanı", "İzmir", "Türkiye");
    static final AirportDetail ESB = new AirportDetail("ESB", "Ankara Esenboğa Havalimanı", "Ankara", "Türkiye");

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        ObjectProvider<DuffelClient> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(duffel);
        service = new FlightPlacesService(airports, provider, Clock.systemUTC());
        when(airports.search(anyString(), anyInt())).thenReturn(ApiResponse.of(List.of()));
    }

    static JsonNode duffelJson(String json) {
        return JsonMapper.builder().build().readTree(json);
    }

    static String city(String code, String name, String country) {
        return "{\"type\":\"city\",\"iata_code\":\"" + code + "\",\"name\":\"" + name + "\",\"iata_country_code\":\"" + country + "\"}";
    }

    static String airport(String code, String name, String cityName, String country) {
        return "{\"type\":\"airport\",\"iata_code\":\"" + code + "\",\"name\":\"" + name + "\",\"city_name\":\"" + cityName
                + "\",\"iata_country_code\":\"" + country + "\"}";
    }

    Place find(List<Place> places, String type, String code) {
        return places.stream().filter(p -> p.type().equals(type) && p.iataCode().equals(code)).findFirst().orElseThrow();
    }

    @Test
    void istanbulCityTakesTheTurkishName() {
        when(airports.search(eq("İstanbul"), anyInt())).thenReturn(ApiResponse.of(List.of(IST, SAW)));
        when(duffel.placeSuggestions("İstanbul")).thenReturn(duffelJson("[" + city("IST", "Istanbul", "TR") + "]"));
        List<Place> out = service.search("İstanbul");
        Place c = find(out, "city", "IST");
        assertEquals("İstanbul", c.name());
        assertEquals("İstanbul", c.cityName());
        assertEquals("İstanbul Havalimanı", find(out, "airport", "IST").name()); // our airport first, unchanged
    }

    @Test
    void izmirTypedWithoutTurkishLettersAsksOurListWithTheCityName() {
        // "izmir" finds nothing in our list (no folding there), Duffel answers "Izmir": our list is asked with "Izmir"
        when(airports.search(eq("Izmir"), anyInt())).thenReturn(ApiResponse.of(List.of(ADB)));
        when(duffel.placeSuggestions("izmir")).thenReturn(duffelJson("[" + city("IZM", "Izmir", "TR") + ","
                + airport("ADB", "Adnan Menderes Airport", "Izmir", "TR") + "]"));
        List<Place> out = service.search("izmir");
        assertEquals("İzmir", find(out, "city", "IZM").name());
        assertEquals("İzmir", find(out, "city", "IZM").cityName());
        assertEquals("İzmir Adnan Menderes Havalimanı", find(out, "airport", "ADB").name()); // SEARCH-DISCOVERY 19: known airports in Turkish
    }

    @Test
    void istanbulTypedInCapitalsWithoutDot() {
        when(airports.search(eq("ISTANBUL"), anyInt())).thenReturn(ApiResponse.of(List.of(IST)));
        when(duffel.placeSuggestions("ISTANBUL")).thenReturn(duffelJson("[" + city("IST", "Istanbul", "TR") + "]"));
        assertEquals("İstanbul", find(service.search("ISTANBUL"), "city", "IST").name());
    }

    @Test
    void ankaraStaysAnkara() {
        when(airports.search(eq("ank"), anyInt())).thenReturn(ApiResponse.of(List.of(ESB)));
        when(duffel.placeSuggestions("ank")).thenReturn(duffelJson("[" + city("ANK", "Ankara", "TR") + "]"));
        Place c = find(service.search("ank"), "city", "ANK");
        assertEquals("Ankara", c.name());
        assertEquals("Ankara", c.cityName());
    }

    @Test
    void londonTakesItsTurkishNameAndFuzzyRowsGoWhenTheAliasMatched() {
        when(duffel.placeSuggestions("lon")).thenReturn(duffelJson("[" + city("LON", "London", "GB") + ","
                + city("XQZ", "Nowhereabad", "TR") + "]"));
        List<Place> out = service.search("lon");
        assertEquals("Londra Heathrow Havalimanı", out.get(0).name()); // alias table first (Londra, London)
        assertEquals("Londra", find(out, "city", "LON").name());
        assertEquals("London", find(service.search("lon", "en"), "city", "LON").name());
        assertEquals(0, out.stream().filter(p -> p.iataCode().equals("XQZ")).count()); // does not contain "lon"
        verify(airports, never()).search(eq("London"), anyInt()); // foreign cities are never looked up
    }

    @Test
    void kolnFindsCologneFirstAndNotLarsenBay() {
        when(duffel.placeSuggestions("Köln")).thenReturn(duffelJson("[" + airport("KLN", "Larsen Bay Airport", "Larsen Bay", "US") + ","
                + airport("CGN", "Cologne Bonn Airport", "Cologne", "DE") + "]"));
        List<Place> out = service.search("Köln");
        assertEquals("CGN", out.get(0).iataCode());
        assertEquals("Köln Bonn Havalimanı", out.get(0).name());
        assertEquals(0, out.stream().filter(p -> p.iataCode().equals("KLN")).count());
        assertEquals("Cologne Bonn Airport", service.search("Köln", "en").get(0).name());
    }

    @Test
    void kapadokyaSaysWhy() {
        when(duffel.placeSuggestions("Kapadokya")).thenReturn(duffelJson("[]"));
        List<Place> out = service.search("Kapadokya");
        assertEquals("NAV", out.get(0).iataCode());
        assertEquals("ASR", out.get(1).iataCode());
        assertEquals("Kapadokya için en yakın: Nevşehir, Kayseri", out.get(0).reason());
    }

    @Test
    void unknownTurkishCitiesStayAsTheyCome() {
        when(duffel.placeSuggestions("now")).thenReturn(duffelJson("[" + city("XQZ", "Nowhereabad", "TR") + "]"));
        assertEquals("Nowhereabad", find(service.search("now"), "city", "XQZ").name());
    }

    @Test
    void londonStaysLondonInEnglish() {
        when(duffel.placeSuggestions("lon")).thenReturn(duffelJson("[" + city("LON", "London", "GB") + ","
                + city("XQZ", "Nowhereabad", "TR") + "]"));
        List<Place> out = service.search("lon", "en");
        assertEquals("London", find(out, "city", "LON").name());
        verify(airports, never()).search(eq("London"), anyInt()); // foreign cities are never looked up
    }

    @Test
    void foldTreatsTurkishLettersAndCaseAlike() {
        assertEquals(FlightPlacesService.fold("İstanbul"), FlightPlacesService.fold("Istanbul"));
        assertEquals(FlightPlacesService.fold("İZMİR"), FlightPlacesService.fold("izmir"));
        assertEquals(FlightPlacesService.fold("Muğla"), FlightPlacesService.fold("Mugla"));
        assertEquals(FlightPlacesService.fold("Şanlıurfa"), FlightPlacesService.fold("Sanliurfa"));
    }
}
