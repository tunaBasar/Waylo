package com.waylo.hotelservice.security;

import com.waylo.hotelservice.client.AuthAccessClient;
import com.waylo.hotelservice.client.AccessDecision;
import com.waylo.hotelservice.domain.Hotel;
import com.waylo.hotelservice.exception.AccessDeniedException;
import com.waylo.hotelservice.exception.AuthenticationRequiredException;
import com.waylo.hotelservice.exception.AuthorizationUnavailableException;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.repository.HotelRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class HotelAccessGuardTest {

    @Mock
    private AuthAccessClient authAccessClient;

    @Mock
    private HotelRepository hotelRepository;

    @InjectMocks
    private HotelAccessGuard guard;

    private final UUID userId = UUID.randomUUID();
    private final UUID orgId = UUID.randomUUID();
    private final UUID hotelId = UUID.randomUUID();

    @Test
    void requireCreate_allowed_passes() {
        when(authAccessClient.check(eq(userId), eq(orgId), any(), eq("HOTEL_CREATE")))
                .thenReturn(new AccessDecision(true, List.of("ADMIN"), true, List.of()));

        guard.requireCreate(userId, orgId);

        verify(authAccessClient).check(userId, orgId, null, "HOTEL_CREATE");
    }

    @Test
    void requireCreate_denied_throwsAccessDenied() {
        when(authAccessClient.check(eq(userId), eq(orgId), any(), eq("HOTEL_CREATE")))
                .thenReturn(new AccessDecision(false, List.of()));

        assertThatThrownBy(() -> guard.requireCreate(userId, orgId))
                .isInstanceOf(AccessDeniedException.class)
                .hasMessage("Not allowed to perform this action");
    }

    @Test
    void requireCreate_nullUserId_throwsAuthenticationRequired() {
        assertThatThrownBy(() -> guard.requireCreate(null, orgId))
                .isInstanceOf(AuthenticationRequiredException.class)
                .hasMessage("Authentication required");

        verify(authAccessClient, never()).check(any(), any(), any(), any());
    }

    @Test
    void requireCreate_clientException_throwsAuthorizationUnavailable() {
        when(authAccessClient.check(eq(userId), eq(orgId), any(), eq("HOTEL_CREATE")))
                .thenThrow(new RuntimeException("service down"));

        assertThatThrownBy(() -> guard.requireCreate(userId, orgId))
                .isInstanceOf(AuthorizationUnavailableException.class)
                .hasMessage("Authorization service unavailable");
    }

    @Test
    void requireCreate_nullDecision_throwsAccessDenied() {
        when(authAccessClient.check(eq(userId), eq(orgId), any(), eq("HOTEL_CREATE")))
                .thenReturn(null);

        assertThatThrownBy(() -> guard.requireCreate(userId, orgId))
                .isInstanceOf(AccessDeniedException.class)
                .hasMessage("Not allowed to perform this action");
    }

    @Test
    void requireHotelManage_allowed_passes() {
        Hotel hotel = new Hotel();
        hotel.setId(hotelId);
        hotel.setOrganizationId(orgId);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(authAccessClient.check(eq(userId), eq(orgId), eq(hotelId), eq("HOTEL_MANAGE")))
                .thenReturn(new AccessDecision(true, List.of("MANAGER"), true, List.of()));

        guard.requireHotelManage(userId, hotelId);

        verify(authAccessClient).check(userId, orgId, hotelId, "HOTEL_MANAGE");
    }

    @Test
    void requireHotelManage_missingHotel_throwsResourceNotFoundException() {
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> guard.requireHotelManage(userId, hotelId))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessageContaining("Hotel");

        verify(authAccessClient, never()).check(any(), any(), any(), any());
    }

    @Test
    void requireHotelManage_usesHotelOwnOrganizationId_notClientSupplied() {
        Hotel hotel = new Hotel();
        hotel.setId(hotelId);
        hotel.setOrganizationId(orgId);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(authAccessClient.check(eq(userId), eq(orgId), eq(hotelId), eq("HOTEL_MANAGE")))
                .thenReturn(new AccessDecision(true, List.of(), true, List.of()));

        guard.requireHotelManage(userId, hotelId);

        // Verify auth service was called with the hotel's orgId, not a hypothetical client-supplied one
        verify(authAccessClient).check(userId, orgId, hotelId, "HOTEL_MANAGE");
    }

    @Test
    void requireRoomManage_allowed_passes() {
        Hotel hotel = new Hotel();
        hotel.setId(hotelId);
        hotel.setOrganizationId(orgId);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(authAccessClient.check(eq(userId), eq(orgId), eq(hotelId), eq("ROOM_MANAGE")))
                .thenReturn(new AccessDecision(true, List.of("USER"), true, List.of()));

        guard.requireRoomManage(userId, hotelId);

        verify(authAccessClient).check(userId, orgId, hotelId, "ROOM_MANAGE");
    }

    @Test
    void canReadOrganization_admin_trueWithoutAuthCall() {
        assertThat(guard.canReadOrganization(userId, "ADMIN", orgId)).isTrue();
        verifyNoInteractions(authAccessClient);
    }

    @Test
    void canReadOrganization_member_true() {
        when(authAccessClient.check(userId, orgId, null, "HOTEL_READ")).thenReturn(new AccessDecision(true, List.of("HOTEL_STAFF"), true, List.of()));
        assertThat(guard.canReadOrganization(userId, "USER", orgId)).isTrue();
    }

    @Test
    void canReadOrganization_nonMember_false() {
        when(authAccessClient.check(userId, orgId, null, "HOTEL_READ")).thenReturn(new AccessDecision(false, List.of()));
        assertThat(guard.canReadOrganization(userId, "USER", orgId)).isFalse();
    }

    @Test
    void canReadOrganization_anonymousOrOutage_false() {
        assertThat(guard.canReadOrganization(null, null, orgId)).isFalse();
        when(authAccessClient.check(userId, orgId, null, "HOTEL_READ")).thenThrow(new RuntimeException("down"));
        assertThat(guard.canReadOrganization(userId, "USER", orgId)).isFalse();
    }

    // ===== requireReadable (U11) =====

    private Hotel readableHotel(com.waylo.hotelservice.domain.PublicationStatus status, boolean active, UUID org) {
        Hotel hotel = new Hotel();
        hotel.setId(hotelId);
        hotel.setOrganizationId(org);
        hotel.setActive(active);
        hotel.setPublicationStatus(status);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        return hotel;
    }

    @Test
    void requireReadable_publishedActiveActiveOrg_passesForAnonymous() {
        readableHotel(com.waylo.hotelservice.domain.PublicationStatus.PUBLISHED, true, orgId);
        when(authAccessClient.activeOrganizationIds()).thenReturn(List.of(orgId));
        guard.requireReadable(null, null, hotelId);
        verify(authAccessClient, never()).check(any(), any(), any(), any());
    }

    @Test
    void requireReadable_unpublished_nonMember_is404() {
        for (com.waylo.hotelservice.domain.PublicationStatus s : com.waylo.hotelservice.domain.PublicationStatus.values()) {
            if (s == com.waylo.hotelservice.domain.PublicationStatus.PUBLISHED) continue;
            readableHotel(s, true, orgId);
            when(authAccessClient.check(userId, orgId, null, "HOTEL_READ")).thenReturn(new AccessDecision(false, List.of()));
            assertThatThrownBy(() -> guard.requireReadable(userId, "USER", hotelId))
                    .as(s.name()).isInstanceOf(ResourceNotFoundException.class);
            assertThatThrownBy(() -> guard.requireReadable(null, null, hotelId))
                    .as(s.name()).isInstanceOf(ResourceNotFoundException.class);
        }
    }

    @Test
    void requireReadable_unpublished_memberAndAdmin_pass() {
        readableHotel(com.waylo.hotelservice.domain.PublicationStatus.DRAFT, true, orgId);
        when(authAccessClient.check(userId, orgId, null, "HOTEL_READ")).thenReturn(new AccessDecision(true, List.of("OWNER"), true, List.of()));
        guard.requireReadable(userId, "USER", hotelId);
        guard.requireReadable(UUID.randomUUID(), "ADMIN", hotelId);
    }

    @Test
    void requireReadable_publishedButInactiveOrOrgNotActive_hiddenFromNonMembers() {
        readableHotel(com.waylo.hotelservice.domain.PublicationStatus.PUBLISHED, false, orgId);
        assertThatThrownBy(() -> guard.requireReadable(null, null, hotelId)).isInstanceOf(ResourceNotFoundException.class);

        readableHotel(com.waylo.hotelservice.domain.PublicationStatus.PUBLISHED, true, orgId);
        when(authAccessClient.activeOrganizationIds()).thenReturn(List.of());
        assertThatThrownBy(() -> guard.requireReadable(null, null, hotelId)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void requireReadable_authOutage_failsClosed() {
        readableHotel(com.waylo.hotelservice.domain.PublicationStatus.PUBLISHED, true, orgId);
        when(authAccessClient.activeOrganizationIds()).thenThrow(new RuntimeException("down"));
        when(authAccessClient.check(any(), any(), any(), any())).thenThrow(new RuntimeException("down"));
        assertThatThrownBy(() -> guard.requireReadable(userId, "USER", hotelId)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void requireOwnSale_suspendedCompany_refused_activeCompany_passes() {
        readableHotel(com.waylo.hotelservice.domain.PublicationStatus.PUBLISHED, true, orgId);
        when(authAccessClient.check(userId, orgId, hotelId, "RESERVATION_REDEEM")).thenReturn(new AccessDecision(true, List.of("HOTEL_STAFF"), true, List.of()));
        when(authAccessClient.activeOrganizationIds()).thenReturn(List.of());
        assertThatThrownBy(() -> guard.requireOwnSale(userId, hotelId)).isInstanceOf(com.waylo.hotelservice.exception.AccessDeniedException.class)
                .hasMessageContaining("askıya");
        // serving a paid booking (redeem) stays open
        guard.requireReservationRedeem(userId, hotelId);
        when(authAccessClient.activeOrganizationIds()).thenReturn(List.of(orgId));
        guard.requireOwnSale(userId, hotelId);
    }

    @Test
    void requireReadable_unknownHotel_404() {
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> guard.requireReadable(null, null, hotelId)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void requireReservationRead_asksForReservationRead_soTheReceptionSeesOwnSales() {
        Hotel hotel = new Hotel();
        hotel.setOrganizationId(orgId);
        when(hotelRepository.findById(hotelId)).thenReturn(Optional.of(hotel));
        when(authAccessClient.check(userId, orgId, hotelId, "RESERVATION_READ")).thenReturn(new AccessDecision(true, List.of("HOTEL_STAFF"), true, List.of()));

        guard.requireReservationRead(userId, hotelId);

        verify(authAccessClient).check(userId, orgId, hotelId, "RESERVATION_READ");
    }

    // authz 01.01 (mosquito): staff and manager of hotel A read and wrote the own sales of hotel B of the same chain
    private final UUID hotelB = UUID.randomUUID();

    private void hotel(UUID id) {
        Hotel h = new Hotel();
        h.setId(id);
        h.setOrganizationId(orgId);
        lenient().when(hotelRepository.findById(id)).thenReturn(Optional.of(h));
    }

    private void answer(UUID hotel, String permission, AccessDecision d) {
        when(authAccessClient.check(userId, orgId, hotel, permission)).thenReturn(d);
    }

    @Test
    void staffOfHotelAReadsAButNotB() {
        hotel(hotelId); hotel(hotelB);
        AccessDecision staffA = new AccessDecision(true, List.of("HOTEL_STAFF"), false, List.of(hotelId));
        answer(hotelId, "RESERVATION_READ", staffA);
        answer(hotelB, "RESERVATION_READ", staffA);
        guard.requireReservationRead(userId, hotelId);
        assertThatThrownBy(() -> guard.requireReservationRead(userId, hotelB))
                .isInstanceOf(AccessDeniedException.class).hasMessage("Not allowed to perform this action");
    }

    @Test
    void managerOfHotelAWritesAButNotB() {
        hotel(hotelId); hotel(hotelB);
        AccessDecision managerA = new AccessDecision(true, List.of("HOTEL_MANAGER"), false, List.of(hotelId));
        answer(hotelId, "RESERVATION_REDEEM", managerA);
        answer(hotelB, "RESERVATION_REDEEM", managerA);
        guard.requireReservationRedeem(userId, hotelId);
        assertThatThrownBy(() -> guard.requireReservationRedeem(userId, hotelB)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> guard.requireOwnSale(userId, hotelB)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void ownerOfTheCompanyReachesEveryHotel() {
        hotel(hotelB);
        answer(hotelB, "RESERVATION_READ", new AccessDecision(true, List.of("ORGANIZATION_OWNER"), true, List.of()));
        guard.requireReservationRead(userId, hotelB);
    }

    @Test
    void anOldAuthAnswerWithoutScopeLetsOnlyCompanyRolesThrough() {
        hotel(hotelB);
        answer(hotelB, "RESERVATION_READ", new AccessDecision(true, List.of("HOTEL_STAFF")));
        assertThatThrownBy(() -> guard.requireReservationRead(userId, hotelB)).isInstanceOf(AccessDeniedException.class);
        reset(authAccessClient);
        answer(hotelB, "RESERVATION_READ", new AccessDecision(true, List.of("ORGANIZATION_STAFF")));
        guard.requireReservationRead(userId, hotelB);
    }

    @Test
    void anUnpublishedHotelBIsNotReadableForStaffOfA() {
        when(authAccessClient.check(userId, orgId, null, "HOTEL_READ"))
                .thenReturn(new AccessDecision(true, List.of("HOTEL_STAFF"), false, List.of(hotelId)));
        assertThat(guard.canReadHotel(userId, "PARTNER", orgId, hotelId)).isTrue();
        assertThat(guard.canReadHotel(userId, "PARTNER", orgId, hotelB)).isFalse();
        assertThat(guard.canReadOrganization(userId, "PARTNER", orgId)).isTrue();
        assertThat(guard.canReadHotel(null, "ADMIN", orgId, hotelB)).isTrue();
    }
}
