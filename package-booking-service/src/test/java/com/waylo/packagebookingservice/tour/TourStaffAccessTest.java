package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.client.AuthOrganizationClient;
import com.waylo.packagebookingservice.event.OutboxWriter;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** BUSINESS-STAFF-CONTRACT (D128): the agency's staff reads the participant list (TOUR_DESK) and changes nothing. */
class TourStaffAccessTest {

    private final AuthAccessClient access = mock(AuthAccessClient.class);
    private final TourService service = new TourService(mock(TourRepository.class), mock(TourDepartureRepository.class),
            mock(TourPhotoRepository.class), mock(TourHoldRepository.class), mock(AgencyDocumentRepository.class), access,
            mock(AuthOrganizationClient.class), Clock.systemUTC(), 30, mock(OutboxWriter.class));
    private final UUID user = UUID.randomUUID();
    private final UUID org = UUID.randomUUID();

    @Test
    void participantListAsksTourDesk_everythingElseTourManage() {
        when(access.check(user, org, "TOUR_DESK")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("ORGANIZATION_STAFF")));
        when(access.check(user, org, "TOUR_MANAGE")).thenReturn(new AuthAccessClient.AccessDecision(false, List.of("ORGANIZATION_STAFF")));

        service.requireTourDesk(user, org);
        assertThatThrownBy(() -> service.requireTourManage(user, org)).isInstanceOf(AccessDeniedException.class);
        verify(access).check(eq(user), eq(org), eq("TOUR_DESK"));
    }
}
