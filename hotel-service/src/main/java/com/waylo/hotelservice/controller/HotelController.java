package com.waylo.hotelservice.controller;

import com.waylo.hotelservice.amenity.AmenityMatch;
import com.waylo.hotelservice.amenity.AmenityService;
import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.dto.HotelRequest;
import com.waylo.hotelservice.dto.HotelResponse;
import com.waylo.hotelservice.dto.HotelSearchItem;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.media.HotelMediaService;
import com.waylo.hotelservice.publication.HotelPublicationService;
import com.waylo.hotelservice.security.HotelAccessGuard;
import com.waylo.hotelservice.service.HotelService;
import com.waylo.hotelservice.service.HotelSearchService;
import com.waylo.hotelservice.service.ReviewService;
import org.springframework.format.annotation.DateTimeFormat;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/hotels")
public class HotelController {

    private final HotelService hotelService;
    private final HotelAccessGuard accessGuard;
    private final HotelSearchService hotelSearchService;
    private final ReviewService reviewService;
    private final HotelMediaService mediaService;
    private final HotelPublicationService publicationService;
    private final AmenityService amenityService;

    public HotelController(HotelService hotelService, HotelAccessGuard accessGuard, HotelSearchService hotelSearchService,
                           ReviewService reviewService, HotelPublicationService publicationService,
                           HotelMediaService mediaService, AmenityService amenityService) {
        this.amenityService = amenityService;
        this.mediaService = mediaService;
        this.publicationService = publicationService;
        this.reviewService = reviewService;
        this.hotelService = hotelService;
        this.accessGuard = accessGuard;
        this.hotelSearchService = hotelSearchService;
    }

    @PostMapping
    public ResponseEntity<ApiResponse<HotelResponse>> create(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                              @Valid @RequestBody HotelRequest request) {
        accessGuard.requireCreate(userId, request.organizationId());
        HotelResponse response = hotelService.create(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(response, "Hotel created"));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<HotelResponse>> getById(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                               @RequestHeader(value = "X-User-Role", required = false) String role,
                                                               @PathVariable UUID id) {
        HotelResponse response = hotelService.getById(id);
        if (!hotelService.isPublic(id) && !accessGuard.canReadHotel(userId, role, response.organizationId(), id)) {
            // Unpublished hotels are invisible to everyone but the owning organization's members and ADMIN.
            throw new ResourceNotFoundException("Hotel", "id", id);
        }
        return ResponseEntity.ok(ApiResponse.of(withCovers(List.of(reviewService.enrich(response))).get(0)));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<HotelResponse>>> getAll(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam(required = false) UUID organizationId) {
        List<HotelResponse> hotels;
        if (organizationId == null) {
            // Public catalogue: the customer list loads this first, so it needs the cover photo too (F61).
            return ResponseEntity.ok(ApiResponse.of(withCovers(reviewService.enrich(hotelService.getAll()))));
        } else if (accessGuard.readDecision(userId, role, organizationId) instanceof com.waylo.hotelservice.client.AccessDecision d) {
            // authz 01.01: a hotel role sees its own hotels in full, the other hotels of the chain only when public
            List<HotelResponse> own = hotelService.getByOrganization(organizationId).stream().filter(h -> d.covers(h.id())).toList();
            List<UUID> ownIds = own.stream().map(HotelResponse::id).toList();
            hotels = new java.util.ArrayList<>(own);
            if (!Boolean.TRUE.equals(d.allHotels())) {
                hotelService.getPublicByOrganization(organizationId).stream().filter(h -> !ownIds.contains(h.id())).forEach(hotels::add);
            }
        } else {
            hotels = hotelService.getPublicByOrganization(organizationId);
        }
        return ResponseEntity.ok(ApiResponse.of(reviewService.enrich(hotels)));
    }

    @GetMapping("/search")
    public ResponseEntity<? extends ApiResponse<?>> search(
            @RequestParam(required = false) String city,
            @RequestParam(required = false) String country,
            @RequestParam(required = false) Integer minStars,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkIn,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkOut,
            @RequestParam(defaultValue = "1") int rooms,
            @RequestParam(required = false) Integer adults,
            @RequestParam(required = false) List<Integer> childrenAges,
            @RequestParam(required = false) List<String> amenities) {
        AmenityMatch match = amenityService.match(amenities);
        if (checkIn == null && checkOut == null) {
            List<HotelResponse> found = match == null ? hotelService.search(city, country, minStars)
                    : hotelService.searchAmong(match.hotelIds(), city, country, minStars);
            return ResponseEntity.ok(ApiResponse.of(withCovers(reviewService.enrich(found))));
        }
        List<HotelSearchService.Hit> hits = hotelSearchService.searchWithOffers(
                city, country, minStars, checkIn, checkOut, rooms, adults == null ? rooms : adults, childrenAges, match);
        List<HotelResponse> enriched = withCovers(reviewService.enrich(
                hits.stream().map(HotelSearchService.Hit::hotel).toList()));
        List<HotelSearchItem> items = new java.util.ArrayList<>();
        for (int i = 0; i < enriched.size(); i++) {
            items.add(HotelSearchItem.of(enriched.get(i), hits.get(i).cheapestOffer()));
        }
        return ResponseEntity.ok(ApiResponse.of(items));
    }

    private List<HotelResponse> withCovers(List<HotelResponse> hotels) {
        java.util.Map<UUID, HotelMediaService.Cover> covers = mediaService.covers(
                hotels.stream().map(HotelResponse::id).collect(java.util.stream.Collectors.toSet()));
        return hotels.stream().map(h -> {
            HotelMediaService.Cover c = covers.get(h.id());
            return c == null ? h.withCover(null, null) : h.withCover(c.mediaId(), c.credit());
        }).toList();
    }

    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<HotelResponse>> update(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                              @PathVariable UUID id,
                                                              @Valid @RequestBody HotelRequest request) {
        accessGuard.requireHotelManage(userId, id);
        publicationService.assertDirectEditable(id, request.organizationId());
        return ResponseEntity.ok(ApiResponse.of(hotelService.update(id, request), "Hotel updated"));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                        @PathVariable UUID id) {
        accessGuard.requireHotelManage(userId, id);
        publicationService.assertDeletable(id);
        hotelService.delete(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/deactivate")
    public ResponseEntity<ApiResponse<HotelResponse>> deactivate(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                  @PathVariable UUID id) {
        accessGuard.requireHotelManage(userId, id);
        return ResponseEntity.ok(ApiResponse.of(hotelService.deactivate(id), "Hotel deactivated"));
    }

    @PostMapping("/{id}/activate")
    public ResponseEntity<ApiResponse<HotelResponse>> activate(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                @PathVariable UUID id) {
        accessGuard.requireHotelManage(userId, id);
        return ResponseEntity.ok(ApiResponse.of(hotelService.activate(id), "Hotel activated"));
    }
}
