package com.waylo.hotelservice.service;

import com.waylo.hotelservice.client.ActiveOrganizationIdsCache;
import com.waylo.hotelservice.documents.ExpiredCertificateHotelIdsCache;
import com.waylo.hotelservice.domain.Hotel;
import com.waylo.hotelservice.domain.PublicationStatus;
import com.waylo.hotelservice.dto.HotelMapper;
import com.waylo.hotelservice.dto.HotelRequest;
import com.waylo.hotelservice.dto.HotelResponse;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.repository.HotelRepository;
import com.waylo.hotelservice.util.PlaceNames;
import com.waylo.hotelservice.util.TouristTowns;
import com.waylo.hotelservice.util.TurkishProvinces;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

@Service
@Transactional
public class HotelServiceImpl implements HotelService {

    private static final Logger log = LoggerFactory.getLogger(HotelServiceImpl.class);

    private final HotelRepository hotelRepository;
    private final HotelMapper hotelMapper;
    private final ActiveOrganizationIdsCache activeOrganizations;
    private final ExpiredCertificateHotelIdsCache expiredCertificates;

    public HotelServiceImpl(HotelRepository hotelRepository, HotelMapper hotelMapper, ActiveOrganizationIdsCache activeOrganizations,
                            ExpiredCertificateHotelIdsCache expiredCertificates) {
        this.hotelRepository = hotelRepository;
        this.hotelMapper = hotelMapper;
        this.activeOrganizations = activeOrganizations;
        this.expiredCertificates = expiredCertificates;
    }

    @Override
    public HotelResponse create(HotelRequest request) {
        Hotel hotel = hotelMapper.toEntity(request);
        hotel.setCity(TurkishProvinces.canonical(hotel.getCity()));
        hotel = hotelRepository.save(hotel);
        return hotelMapper.toResponse(hotel);
    }

    /**
     * Unfiltered lookup by ID. Intentionally NOT subject to the public projection below:
     * auth-service's RoleGrantService calls this endpoint service-to-service to verify a
     * hotel's organizationId while granting roles during PENDING approval, before the org
     * (and therefore the hotel) would ever appear in the public listing. Filtering this method
     * would break that internal verification flow for PENDING organizations.
     */
    @Override
    @Transactional(readOnly = true)
    public HotelResponse getById(UUID id) {
        Hotel hotel = findHotelOrThrow(id);
        return hotelMapper.toResponse(hotel);
    }

    /**
     * Public, unauthenticated browse projection: excludes inactive hotels and hotels whose
     * organization is not ACTIVE (PENDING/SUSPENDED), and hotels with no owning
     * organization. See filterPublic().
     */
    @Override
    @Transactional(readOnly = true)
    public List<HotelResponse> getAll() {
        return filterPublic(hotelRepository.findAll()).stream()
                .map(hotelMapper::toResponse)
                .toList();
    }

    /**
     * Sehir ve/veya ulkeye gore otel arama. Same public projection as getAll().
     */
    @Override
    @Transactional(readOnly = true)
    public List<HotelResponse> search(String city, String country, Integer minStars) {
        Stream<Hotel> stream = hotelRepository.findAll().stream()
                .filter(h -> TouristTowns.matchesArea(h.getCity(), city))
                .filter(h -> PlaceNames.matches(h.getCountry(), country));
        List<Hotel> visible = filterPublic(stream.toList());
        Stream<Hotel> result = visible.stream();
        if (minStars != null) {
            result = result.filter(h -> h.getStarRating() >= minStars);
        }
        return result.map(hotelMapper::toResponse).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<HotelResponse> searchAmong(java.util.Collection<UUID> ids, String city, String country, Integer minStars) {
        if (ids.isEmpty()) {
            return List.of();
        }
        List<Hotel> visible = filterPublic(hotelRepository.findAllById(ids).stream()
                .filter(h -> TouristTowns.matchesArea(h.getCity(), city))
                .filter(h -> PlaceNames.matches(h.getCountry(), country))
                .filter(h -> minStars == null || h.getStarRating() >= minStars)
                .toList());
        return visible.stream().map(hotelMapper::toResponse).toList();
    }

    @Override
    public HotelResponse update(UUID id, HotelRequest request) {
        Hotel hotel = findHotelOrThrow(id);
        hotelMapper.updateEntity(request, hotel);
        hotel.setCity(TurkishProvinces.canonical(hotel.getCity()));
        // Only DRAFT/REJECTED hotels reach here (controller gate): live content edited in place.
        hotel.setContentVersion(hotel.getContentVersion() + 1);
        hotel = hotelRepository.save(hotel);
        return hotelMapper.toResponse(hotel);
    }

    @Override
    public void delete(UUID id) {
        if (!hotelRepository.existsById(id)) {
            throw new ResourceNotFoundException("Hotel", "id", id);
        }
        hotelRepository.deleteById(id);
    }

    @Override
    public HotelResponse deactivate(UUID id) {
        Hotel hotel = findHotelOrThrow(id);
        rejectIfArchived(hotel);
        hotel.setActive(false);
        hotel = hotelRepository.save(hotel);
        return hotelMapper.toResponse(hotel);
    }

    @Override
    public HotelResponse activate(UUID id) {
        Hotel hotel = findHotelOrThrow(id);
        rejectIfArchived(hotel);
        hotel.setActive(true);
        hotel = hotelRepository.save(hotel);
        return hotelMapper.toResponse(hotel);
    }

    /**
     * Management projection scoped to one organization (partner dashboard), intentionally NOT
     * subject to the public projection: an organization's own owner/manager must see their
     * draft/inactive hotels and hotels while their organization is still PENDING approval.
     */
    @Override
    @Transactional(readOnly = true)
    public List<HotelResponse> getByOrganization(UUID organizationId) {
        return hotelRepository.findByOrganizationId(organizationId).stream()
                .map(hotelMapper::toResponse)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<HotelResponse> getPublicByOrganization(UUID organizationId) {
        return filterPublic(hotelRepository.findByOrganizationId(organizationId)).stream()
                .map(hotelMapper::toResponse)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public boolean isPublic(UUID id) {
        return !filterPublic(List.of(findHotelOrThrow(id))).isEmpty();
    }

    /**
     * Public projection: PUBLISHED + active hotels whose organization is ACTIVE. Fails closed (empty) when the active organization lookup fails.
     */
    private List<Hotel> filterPublic(List<Hotel> hotels) {
        List<Hotel> orgOwned = hotels.stream()
                .filter(h -> h.getPublicationStatus() == PublicationStatus.PUBLISHED && h.isActive())
                .toList();
        if (orgOwned.isEmpty()) {
            return List.of();
        }

        List<UUID> activeOrgIdList;
        try {
            activeOrgIdList = activeOrganizations.get();
        } catch (RuntimeException e) {
            log.warn("Failed to fetch active organization ids for public hotel projection, hiding all hotels: {}", e.getMessage());
            activeOrgIdList = null;
        }

        if (activeOrgIdList == null) {
            return List.of();
        }

        Set<UUID> activeOrgIds = new HashSet<>(activeOrgIdList);
        // Contract 1.8: hotels whose approved tourism certificates are all expired are delisted (fails open, warns).
        Set<UUID> expiredHotelIds = expiredCertificates.get();
        List<Hotel> result = new ArrayList<>();
        for (Hotel hotel : orgOwned) {
            if (activeOrgIds.contains(hotel.getOrganizationId()) && !expiredHotelIds.contains(hotel.getId())) {
                result.add(hotel);
            }
        }
        return result;
    }

    private static void rejectIfArchived(Hotel hotel) {
        if (hotel.getPublicationStatus() == PublicationStatus.ARCHIVED) {
            throw com.waylo.hotelservice.exception.PublicationException.conflict("HOTEL_ARCHIVED", "Hotel is archived");
        }
    }

    private Hotel findHotelOrThrow(UUID id) {
        return hotelRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel", "id", id));
    }
}
