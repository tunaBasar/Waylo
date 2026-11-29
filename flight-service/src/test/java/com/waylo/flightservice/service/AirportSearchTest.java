package com.waylo.flightservice.service;

import com.waylo.flightservice.domain.Airport;
import com.waylo.flightservice.dto.AirportMapper;
import com.waylo.flightservice.dto.AirportResponse;
import com.waylo.flightservice.exception.InvalidQueryException;
import com.waylo.flightservice.repository.AirportRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AirportSearchTest {

    private final AirportRepository repository = mock(AirportRepository.class);
    private final AirportMapper mapper = mock(AirportMapper.class);
    private AirportServiceImpl service;

    private static Airport airport(String iata, String name, String city) {
        Airport a = new Airport();
        a.setIataCode(iata);
        a.setName(name);
        a.setCity(city);
        a.setCountry("Türkiye");
        a.setTimezone("Europe/Istanbul");
        return a;
    }

    @BeforeEach
    void setUp() {
        service = new AirportServiceImpl(repository, mapper);
        when(mapper.toResponse(any(Airport.class))).thenAnswer(inv -> {
            Airport a = inv.getArgument(0);
            return new AirportResponse(null, a.getIataCode(), a.getName(), a.getCity(), a.getCountry(),
                    a.getTimezone(), null, null, null, null);
        });
        when(repository.findAll()).thenReturn(List.of(
                airport("ESB", "Ankara Esenboğa Havalimanı", "Ankara"),
                airport("IST", "İstanbul Havalimanı", "İstanbul"),
                airport("SAW", "İstanbul Sabiha Gökçen Havalimanı", "İstanbul"),
                airport("ADB", "İzmir Adnan Menderes Havalimanı", "İzmir"),
                airport("AYT", "Antalya Havalimanı", "Antalya"),
                airport("GZP", "Gazipaşa-Alanya Havalimanı", "Alanya")));
    }

    private List<String> codes(String q, Integer limit) {
        return service.search(q, limit).stream().map(AirportResponse::iataCode).toList();
    }

    @Test
    void exactIataCodeRanksFirst() {
        assertThat(codes("ist", null)).first().isEqualTo("IST");
    }

    @Test
    void turkishLettersAndCaseAreFolded() {
        assertThat(codes("ESENBOGA", null)).containsExactly("ESB");
        assertThat(codes("İzmir", null)).containsExactly("ADB");
        assertThat(codes("gokcen", null)).containsExactly("SAW");
    }

    @Test
    void prefixBeforeWordPrefixBeforeContains() {
        // "an": Ankara (prefix of city/name), Alanya? no. Antalya prefix. Adnan word prefix? no, "adnan" starts with "ad".
        List<String> result = codes("an", null);
        assertThat(result).containsExactly("ESB", "AYT");
        // 3+ chars contains: "ura" is inside "Ankara"
        assertThat(codes("kar", null)).containsExactly("ESB");
        // word prefix: "alanya" word in Gazipasa-Alanya
        assertThat(codes("alan", null)).containsExactly("GZP");
        // 2 chars never use contains
        assertThat(codes("ra", null)).isEmpty();
    }

    @Test
    void tiesAreAlphabetical() {
        assertThat(codes("istanbul", null)).containsExactly("IST", "SAW");
    }

    @Test
    void limitIsClamped() {
        assertThat(codes("havalimani", 2)).hasSize(2);
        assertThat(codes("havalimani", 0)).hasSize(1);
        assertThat(codes("havalimani", -5)).hasSize(1);
        assertThat(codes("havalimani", 500)).hasSize(6);
    }

    @Test
    void defaultLimitIsTen() {
        List<Airport> many = new ArrayList<>();
        for (int i = 0; i < 15; i++) {
            many.add(airport("A" + (char) ('A' + i) + "A", "Test " + i + " Havalimanı", "Test"));
        }
        when(repository.findAll()).thenReturn(many);
        assertThat(service.search("test", null)).hasSize(10);
        assertThat(service.search("test", 100)).hasSize(15);
    }

    @Test
    void blankMissingOrTooLongQueryIsRejected() {
        assertThatThrownBy(() -> service.search(null, null)).isInstanceOf(InvalidQueryException.class);
        assertThatThrownBy(() -> service.search("   ", null)).isInstanceOf(InvalidQueryException.class);
        assertThatThrownBy(() -> service.search("a".repeat(51), null)).isInstanceOf(InvalidQueryException.class);
        assertThat(service.search("a".repeat(50), null)).isEmpty();
    }
}
