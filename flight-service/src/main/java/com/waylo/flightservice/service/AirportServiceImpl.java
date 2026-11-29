package com.waylo.flightservice.service;

import com.waylo.flightservice.domain.Airport;
import com.waylo.flightservice.dto.AirportMapper;
import com.waylo.flightservice.dto.AirportRequest;
import com.waylo.flightservice.dto.AirportResponse;
import com.waylo.flightservice.exception.BusinessRuleException;
import com.waylo.flightservice.exception.DuplicateResourceException;
import com.waylo.flightservice.exception.InvalidQueryException;
import com.waylo.flightservice.exception.ResourceNotFoundException;
import com.waylo.flightservice.repository.AirportRepository;
import com.waylo.flightservice.util.PlaceNames;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.time.ZoneId;

@Service
@Transactional
public class AirportServiceImpl implements AirportService {

    private static final Logger log = LoggerFactory.getLogger(AirportServiceImpl.class);

    private static final Set<String> AVAILABLE_ZONE_IDS = ZoneId.getAvailableZoneIds();

    private static final int MAX_QUERY_LENGTH = 50;
    private static final int DEFAULT_SEARCH_LIMIT = 10;
    private static final int MAX_SEARCH_LIMIT = 20;
    private static final int NO_MATCH = 99;

    private final AirportRepository airportRepository;
    private final AirportMapper airportMapper;

    public AirportServiceImpl(AirportRepository airportRepository, AirportMapper airportMapper) {
        this.airportRepository = airportRepository;
        this.airportMapper = airportMapper;
    }

    @Override
    public AirportResponse create(AirportRequest request) {
        String normalizedIata = normalizeIataCode(request.iataCode());

        if (airportRepository.existsByIataCode(normalizedIata)) {
            throw new DuplicateResourceException("Airport", "iataCode", normalizedIata);
        }

        String trimmedTimezone = trim(request.timezone());
        validateTimezone(trimmedTimezone);

        Airport airport = airportMapper.toEntity(request);
        airport.setIataCode(normalizedIata);
        airport.setName(trim(request.name()));
        airport.setCity(trim(request.city()));
        airport.setCountry(trim(request.country()));
        airport.setTimezone(trimmedTimezone);

        airport = airportRepository.saveAndFlush(airport);
        return airportMapper.toResponse(airport);
    }

    @Override
    @Transactional(readOnly = true)
    public AirportResponse getById(UUID id) {
        Airport airport = airportRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Airport", "id", id));
        return airportMapper.toResponse(airport);
    }

    @Override
    @Transactional(readOnly = true)
    public AirportResponse getByIataCode(String iataCode) {
        String normalizedIata = normalizeIataCode(iataCode);
        Airport airport = airportRepository.findByIataCode(normalizedIata)
                .orElseThrow(() -> new ResourceNotFoundException("Airport", "iataCode", normalizedIata));
        return airportMapper.toResponse(airport);
    }

    @Override
    @Transactional(readOnly = true)
    public List<AirportResponse> getAll() {
        return airportRepository.findAllByOrderByIataCodeAsc().stream()
                .map(airportMapper::toResponse)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<AirportResponse> search(String q, Integer limit) {
        String key = PlaceNames.normalizeForSearch(q);
        if (key == null || key.length() > MAX_QUERY_LENGTH || q.trim().length() > MAX_QUERY_LENGTH) {
            throw new InvalidQueryException("q is required and must be 1 to " + MAX_QUERY_LENGTH + " characters");
        }
        int max = limit == null ? DEFAULT_SEARCH_LIMIT : Math.min(Math.max(limit, 1), MAX_SEARCH_LIMIT);
        record Hit(Airport airport, int rank, String sortKey) {}
        List<Hit> hits = new ArrayList<>();
        for (Airport a : airportRepository.findAll()) {
            int rank = Math.min(rankIata(a.getIataCode(), key),
                    Math.min(rankText(a.getCity(), key), rankText(a.getName(), key)));
            if (rank < NO_MATCH) {
                String sortKey = Objects.toString(PlaceNames.normalizeForSearch(a.getName()), "");
                hits.add(new Hit(a, rank, sortKey));
            }
        }
        return hits.stream()
                .sorted(Comparator.comparingInt(Hit::rank).thenComparing(Hit::sortKey))
                .limit(max)
                .map(h -> airportMapper.toResponse(h.airport()))
                .toList();
    }

    private static int rankIata(String iata, String key) {
        String folded = PlaceNames.normalizeForSearch(iata);
        if (folded == null) {
            return NO_MATCH;
        }
        if (folded.equals(key)) {
            return 0;
        }
        return folded.startsWith(key) ? 1 : NO_MATCH;
    }

    private static int rankText(String value, String key) {
        String folded = PlaceNames.normalizeForSearch(value);
        if (folded == null) {
            return NO_MATCH;
        }
        if (folded.equals(key)) {
            return 0;
        }
        if (folded.startsWith(key)) {
            return 1;
        }
        for (String word : folded.split("[^a-z0-9]+")) {
            if (!word.isEmpty() && word.startsWith(key)) {
                return 2;
            }
        }
        return key.length() >= 3 && folded.contains(key) ? 3 : NO_MATCH;
    }

    @Override
    public AirportResponse update(UUID id, AirportRequest request) {
        String newNormalizedIata = normalizeIataCode(request.iataCode());
        String trimmedTimezone = trim(request.timezone());
        validateTimezone(trimmedTimezone);

        Airport airport = airportRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Airport", "id", id));

        // Check if IATA changed and another airport has it
        String oldIata = airport.getIataCode();
        if (!newNormalizedIata.equals(oldIata) && airportRepository.existsByIataCode(newNormalizedIata)) {
            throw new DuplicateResourceException("Airport", "iataCode", newNormalizedIata);
        }

        airportMapper.updateEntity(request, airport);
        airport.setIataCode(newNormalizedIata);
        airport.setName(trim(request.name()));
        airport.setCity(trim(request.city()));
        airport.setCountry(trim(request.country()));
        airport.setTimezone(trimmedTimezone);

        airport = airportRepository.saveAndFlush(airport);
        return airportMapper.toResponse(airport);
    }

    @Override
    public void delete(UUID id) {
        if (!airportRepository.existsById(id)) {
            throw new ResourceNotFoundException("Airport", "id", id);
        }

        if (airportRepository.isReferencedByFlights(id)) {
            throw new BusinessRuleException("AIRPORT_IN_USE", "Airport is used by flights");
        }

        airportRepository.deleteById(id);
    }

    // --- Helpers ---

    private static String normalizeIataCode(String iataCode) {
        return iataCode.trim().toUpperCase(Locale.ROOT);
    }

    private static String trim(String value) {
        return value != null ? value.trim() : value;
    }

    private static void validateTimezone(String timezone) {
        // Only accept region IDs (e.g. "Europe/Istanbul"), reject offset-style zones (e.g. "+03:00", "Z")
        if (!AVAILABLE_ZONE_IDS.contains(timezone)) {
            throw new IllegalArgumentException("Invalid timezone: " + timezone);
        }
    }
}
