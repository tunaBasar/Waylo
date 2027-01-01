package com.waylo.hotelservice.controller;

import com.waylo.hotelservice.client.AccessDecision;
import com.waylo.hotelservice.domain.Hotel;
import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.dto.HotelRequest;
import com.waylo.hotelservice.dto.HotelResponse;
import com.waylo.hotelservice.exception.AccessDeniedException;
import com.waylo.hotelservice.repository.HotelRepository;
import com.waylo.hotelservice.security.HotelAccessGuard;
import com.waylo.hotelservice.service.HotelService;
import com.waylo.hotelservice.service.HotelSearchService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class HotelControllerTest {

    private final HotelSearchService hotelSearchService = mock(HotelSearchService.class);
    private final HotelService hotelService = mock(HotelService.class);
    private final HotelAccessGuard accessGuard = mock(HotelAccessGuard.class);
    private final HotelRepository hotelRepository = mock(HotelRepository.class);
    private final com.waylo.hotelservice.service.ReviewService reviewService =
            mock(com.waylo.hotelservice.service.ReviewService.class, inv -> inv.getArguments()[0]);
    private final com.waylo.hotelservice.publication.HotelPublicationService publicationService =
            mock(com.waylo.hotelservice.publication.HotelPublicationService.class);
    private final com.waylo.hotelservice.media.HotelMediaService mediaService =
            mock(com.waylo.hotelservice.media.HotelMediaService.class);
    private final com.waylo.hotelservice.amenity.AmenityService amenityService =
            mock(com.waylo.hotelservice.amenity.AmenityService.class);
    @InjectMocks
    private HotelController controller;

    private final UUID hotelId = UUID.randomUUID();
    private final UUID orgId = UUID.randomUUID();
    private final UUID userId = UUID.randomUUID();

    private HotelResponse buildResponse(UUID id) {
        return new HotelResponse(
                id, orgId, "Grand Hotel", "Istanbul", "Turkey",
                "123 Main St", 4, "A great hotel",
                BigDecimal.valueOf(41.0), BigDecimal.valueOf(29.0),
                true, 0, null, null
        );
    }

    @Test
    void create_returns201() {
        HotelRequest request = new HotelRequest(
                "Grand Hotel", "Istanbul", "Turkey",
                "123 Main St", 4, "A great hotel",
                BigDecimal.valueOf(41.0), BigDecimal.valueOf(29.0),
                orgId
        );
        HotelResponse response = buildResponse(hotelId);
        when(hotelService.create(any(HotelRequest.class))).thenReturn(response);

        ResponseEntity<ApiResponse<HotelResponse>> result = controller.create(userId, request);

        assertThat(result.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(result.getBody()).isNotNull();
        assertThat(result.getBody().data()).isEqualTo(response);
        verify(accessGuard).requireCreate(userId, orgId);
    }

    @Test
    void create_guardThrowsAccessDenied_serviceNotCalled() {
        HotelRequest request = new HotelRequest(
                "Grand Hotel", "Istanbul", "Turkey",
                "123 Main St", 4, "A great hotel",
                BigDecimal.valueOf(41.0), BigDecimal.valueOf(29.0),
                orgId
        );
        doThrow(new AccessDeniedException("Not allowed to perform this action")).when(accessGuard).requireCreate(userId, orgId);

        assertThatThrownBy(() -> controller.create(userId, request))
                .isInstanceOf(AccessDeniedException.class);

        verify(hotelService, never()).create(any());
    }

    @Test
    void getById_returns200() {
        HotelResponse response = buildResponse(hotelId);
        when(hotelService.getById(hotelId)).thenReturn(response);
        when(hotelService.isPublic(hotelId)).thenReturn(true);

        ResponseEntity<ApiResponse<HotelResponse>> result = controller.getById(null, null, hotelId);

        assertThat(result.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(result.getBody()).isNotNull();
        assertThat(result.getBody().data().id()).isEqualTo(hotelId);
    }

    @Test
    void getAll_withoutOrganizationId_callsGetAll() {
        HotelResponse response = buildResponse(hotelId);
        when(hotelService.getAll()).thenReturn(List.of(response));

        ResponseEntity<ApiResponse<List<HotelResponse>>> result = controller.getAll(null, null, null);

        assertThat(result.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(hotelService).getAll();
        verify(hotelService, never()).getByOrganization(any());
    }

    @Test
    void getAll_withOrganizationId_callsGetByOrganization() {
        HotelResponse response = buildResponse(hotelId);
        when(accessGuard.readDecision(userId, "ADMIN", orgId)).thenReturn(new com.waylo.hotelservice.client.AccessDecision(true, List.of("ORGANIZATION_OWNER"), true, List.of()));
        when(hotelService.getByOrganization(orgId)).thenReturn(List.of(response));

        ResponseEntity<ApiResponse<List<HotelResponse>>> result = controller.getAll(userId, "ADMIN", orgId);

        assertThat(result.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(hotelService).getByOrganization(orgId);
        verify(hotelService, never()).getAll();
    }

    @Test
    void delete_returns204() {
        doNothing().when(hotelService).delete(hotelId);

        ResponseEntity<Void> result = controller.delete(userId, hotelId);

        assertThat(result.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(accessGuard).requireHotelManage(userId, hotelId);
    }

    @Test
    void delete_guardThrowsAccessDenied_serviceNotCalled() {
        doThrow(new AccessDeniedException("Not allowed")).when(accessGuard).requireHotelManage(userId, hotelId);

        assertThatThrownBy(() -> controller.delete(userId, hotelId))
                .isInstanceOf(AccessDeniedException.class);

        verify(hotelService, never()).delete(hotelId);
    }

    @Test
    void update_returns200() {
        HotelRequest request = new HotelRequest(
                "Updated Hotel", "Istanbul", "Turkey",
                "456 Oak Ave", 5, "Updated",
                BigDecimal.valueOf(41.0), BigDecimal.valueOf(29.0),
                orgId
        );
        HotelResponse response = buildResponse(hotelId);
        when(hotelService.update(eq(hotelId), any(HotelRequest.class))).thenReturn(response);

        ResponseEntity<ApiResponse<HotelResponse>> result = controller.update(userId, hotelId, request);

        assertThat(result.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(result.getBody()).isNotNull();
        verify(accessGuard).requireHotelManage(userId, hotelId);
    }

    @Test
    void update_guardThrowsAccessDenied_serviceNotCalled() {
        HotelRequest request = new HotelRequest(
                "Updated Hotel", "Istanbul", "Turkey",
                "456 Oak Ave", 5, "Updated",
                BigDecimal.valueOf(41.0), BigDecimal.valueOf(29.0),
                orgId
        );
        doThrow(new AccessDeniedException("Not allowed")).when(accessGuard).requireHotelManage(userId, hotelId);

        assertThatThrownBy(() -> controller.update(userId, hotelId, request))
                .isInstanceOf(AccessDeniedException.class);

        verify(hotelService, never()).update(any(), any());
    }

    @Test
    void activate_returns200() {
        HotelResponse response = buildResponse(hotelId);
        when(hotelService.activate(hotelId)).thenReturn(response);

        ResponseEntity<ApiResponse<HotelResponse>> result = controller.activate(userId, hotelId);

        assertThat(result.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(result.getBody()).isNotNull();
        verify(accessGuard).requireHotelManage(userId, hotelId);
    }

    @Test
    void activate_guardThrowsAccessDenied_serviceNotCalled() {
        doThrow(new AccessDeniedException("Not allowed")).when(accessGuard).requireHotelManage(userId, hotelId);

        assertThatThrownBy(() -> controller.activate(userId, hotelId))
                .isInstanceOf(AccessDeniedException.class);

        verify(hotelService, never()).activate(hotelId);
    }

    @Test
    void deactivate_returns200() {
        HotelResponse response = buildResponse(hotelId);
        when(hotelService.deactivate(hotelId)).thenReturn(response);

        ResponseEntity<ApiResponse<HotelResponse>> result = controller.deactivate(userId, hotelId);

        assertThat(result.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(result.getBody()).isNotNull();
        verify(accessGuard).requireHotelManage(userId, hotelId);
    }

    @Test
    void deactivate_guardThrowsAccessDenied_serviceNotCalled() {
        doThrow(new AccessDeniedException("Not allowed")).when(accessGuard).requireHotelManage(userId, hotelId);

        assertThatThrownBy(() -> controller.deactivate(userId, hotelId))
                .isInstanceOf(AccessDeniedException.class);

        verify(hotelService, never()).deactivate(hotelId);
    }

    @Test
    void search_returns200() {
        HotelResponse response = buildResponse(hotelId);
        when(hotelService.search("Istanbul", "Turkey", 4)).thenReturn(List.of(response));

        ResponseEntity<?> result = controller.search("Istanbul", "Turkey", 4, null, null, 1, 1, null, null);

        assertThat(result.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(result.getBody()).isNotNull();
    }

    @Test
    void getAll_publicCatalogue_carriesCoverMediaId() {
        // F61: the customer list loads GET /api/hotels first; its cards need the cover too, not only /search.
        HotelResponse withPhoto = buildResponse(hotelId);
        HotelResponse without = buildResponse(UUID.randomUUID());
        UUID cover = UUID.randomUUID();
        when(hotelService.getAll()).thenReturn(List.of(withPhoto, without));
        when(mediaService.covers(java.util.Set.of(withPhoto.id(), without.id()))).thenReturn(java.util.Map.of(hotelId,
                new com.waylo.hotelservice.media.HotelMediaService.Cover(cover, "Credit A")));

        List<HotelResponse> body = controller.getAll(null, null, null).getBody().data();

        assertThat(body.get(0).coverMediaId()).isEqualTo(cover);
        assertThat(body.get(0).coverCredit()).isEqualTo("Credit A");
        assertThat(body.get(1).coverMediaId()).isNull();
        assertThat(body.get(1).coverCredit()).isNull();
    }

    @Test
    void search_carriesCoverMediaId_nullWhenNoPhoto() {
        HotelResponse withPhoto = buildResponse(hotelId);
        HotelResponse without = buildResponse(UUID.randomUUID());
        UUID cover = UUID.randomUUID();
        when(hotelService.search("Istanbul", "Turkey", 4)).thenReturn(List.of(withPhoto, without));
        when(mediaService.covers(java.util.Set.of(withPhoto.id(), without.id()))).thenReturn(java.util.Map.of(hotelId,
                new com.waylo.hotelservice.media.HotelMediaService.Cover(cover, null)));

        @SuppressWarnings("unchecked")
        List<HotelResponse> body = ((ApiResponse<List<HotelResponse>>) controller
                .search("Istanbul", "Turkey", 4, null, null, 1, 1, null, null).getBody()).data();

        assertThat(body.get(0).coverMediaId()).isEqualTo(cover);
        assertThat(body.get(0).coverCredit()).isNull();
        assertThat(body.get(1).coverMediaId()).isNull();
    }

    @Test
    void getById_unpublished_nonMember_is404() {
        when(hotelService.getById(hotelId)).thenReturn(buildResponse(hotelId));
        when(hotelService.isPublic(hotelId)).thenReturn(false);
        when(accessGuard.canReadHotel(userId, "USER", orgId, hotelId)).thenReturn(false);

        assertThatThrownBy(() -> controller.getById(userId, "USER", hotelId))
                .isInstanceOf(com.waylo.hotelservice.exception.ResourceNotFoundException.class);
    }

    @Test
    void getById_unpublished_anonymous_is404() {
        when(hotelService.getById(hotelId)).thenReturn(buildResponse(hotelId));
        when(hotelService.isPublic(hotelId)).thenReturn(false);

        assertThatThrownBy(() -> controller.getById(null, null, hotelId))
                .isInstanceOf(com.waylo.hotelservice.exception.ResourceNotFoundException.class);
    }

    @Test
    void getById_unpublished_member_is200() {
        when(hotelService.getById(hotelId)).thenReturn(buildResponse(hotelId));
        when(hotelService.isPublic(hotelId)).thenReturn(false);
        when(accessGuard.canReadHotel(userId, "USER", orgId, hotelId)).thenReturn(true);

        assertThat(controller.getById(userId, "USER", hotelId).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void getAll_otherOrganization_nonMember_getsPublicOnly() {
        when(accessGuard.readDecision(userId, "USER", orgId)).thenReturn(null);
        when(hotelService.getPublicByOrganization(orgId)).thenReturn(List.of());

        controller.getAll(userId, "USER", orgId);

        verify(hotelService).getPublicByOrganization(orgId);
        verify(hotelService, never()).getByOrganization(any());
    }

    @Test
    void getAll_ownOrganization_member_getsAll() {
        when(accessGuard.readDecision(userId, "USER", orgId)).thenReturn(new com.waylo.hotelservice.client.AccessDecision(true, List.of("ORGANIZATION_OWNER"), true, List.of()));
        when(hotelService.getByOrganization(orgId)).thenReturn(List.of(buildResponse(hotelId)));

        assertThat(controller.getAll(userId, "USER", orgId).getBody().data()).hasSize(1);
        verify(hotelService, never()).getPublicByOrganization(any());
    }

    @Test
    void getAll_staffOfHotelA_getsAInFullAndOnlyPublicOthers() {
        // authz 01.01: a hotel role of a chain sees the other hotels of the company only as the public does
        UUID hotelB = UUID.randomUUID();
        when(accessGuard.readDecision(userId, "USER", orgId))
                .thenReturn(new com.waylo.hotelservice.client.AccessDecision(true, List.of("HOTEL_STAFF"), false, List.of(hotelId)));
        when(hotelService.getByOrganization(orgId)).thenReturn(List.of(buildResponse(hotelId), buildResponse(hotelB)));
        when(hotelService.getPublicByOrganization(orgId)).thenReturn(List.of());

        assertThat(controller.getAll(userId, "USER", orgId).getBody().data()).extracting(HotelResponse::id).containsExactly(hotelId);
    }

    @Test
    void update_publishedHotel_conflictRequiresRevision_serviceNotCalled() {
        HotelRequest request = new HotelRequest("n", "c", "k", "a", 3, null, null, null, orgId);
        doThrow(com.waylo.hotelservice.exception.PublicationException.conflict("CONTENT_REQUIRES_REVISION", "x"))
                .when(publicationService).assertDirectEditable(hotelId, orgId);

        assertThatThrownBy(() -> controller.update(userId, hotelId, request))
                .isInstanceOfSatisfying(com.waylo.hotelservice.exception.PublicationException.class,
                        e -> assertThat(e.getCode()).isEqualTo("CONTENT_REQUIRES_REVISION"));
        verify(hotelService, never()).update(any(), any());
    }

    @Test
    void update_organizationChange_400_guardRunsFirst() {
        UUID otherOrg = UUID.randomUUID();
        HotelRequest request = new HotelRequest("n", "c", "k", "a", 3, null, null, null, otherOrg);
        doThrow(new com.waylo.hotelservice.exception.PublicationException(400, "ORGANIZATION_CHANGE_NOT_ALLOWED", "x"))
                .when(publicationService).assertDirectEditable(hotelId, otherOrg);

        assertThatThrownBy(() -> controller.update(userId, hotelId, request))
                .isInstanceOfSatisfying(com.waylo.hotelservice.exception.PublicationException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(400));
        verify(accessGuard).requireHotelManage(userId, hotelId);
    }

    @Test
    void delete_hotelWithHistory_409_notDeleted() {
        doThrow(com.waylo.hotelservice.exception.PublicationException.conflict("HOTEL_HAS_HISTORY", "x"))
                .when(publicationService).assertDeletable(hotelId);

        assertThatThrownBy(() -> controller.delete(userId, hotelId))
                .isInstanceOfSatisfying(com.waylo.hotelservice.exception.PublicationException.class,
                        e -> assertThat(e.getCode()).isEqualTo("HOTEL_HAS_HISTORY"));
        verify(hotelService, never()).delete(any());
    }
}
