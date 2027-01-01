package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.client.AuthOrganizationClient;
import com.waylo.packagebookingservice.event.OutboxWriter;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** BUSINESS-STAFF-CONTRACT (D128): the agency's staff reads the participant list (TOUR_DESK) and changes nothing. */
class TourStaffAccessTest {

    private final AuthAccessClient access = mock(AuthAccessClient.class);
    private final TourRepository tourRepo = mock(TourRepository.class);
    private final TourDepartureRepository departureRepo = mock(TourDepartureRepository.class);
    private final TourService service = new TourService(tourRepo, departureRepo,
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

    @Test
    void staffListCarriesTheDepartures_soTheStartPageFindsTodaysDeparture() {
        // z3 01.01.2027: the list had no departures, the guide's start page said "Yaklaşan kalkışlar (0)"
        when(access.check(user, org, "TOUR_DESK")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("ORGANIZATION_STAFF")));
        Tour t = new Tour();
        t.id = UUID.randomUUID(); t.organizationId = org; t.status = Tour.Status.PUBLISHED; t.title = "Kapadokya";
        t.placesJson = "[]"; t.planJson = "[]"; t.includedJson = "[]"; t.excludedJson = "[]";
        TourDeparture d = new TourDeparture();
        d.id = UUID.randomUUID(); d.tourId = t.id; d.startDate = java.time.LocalDate.now(); d.startTime = java.time.LocalTime.of(8, 55);
        d.capacity = 20; d.state = TourDeparture.State.OPEN;
        when(tourRepo.findByOrganizationIdAndStatusNotOrderByUpdatedAtDesc(org, Tour.Status.ARCHIVED)).thenReturn(List.of(t));
        when(departureRepo.findByTourIdOrderByStartDateAscStartTimeAsc(t.id)).thenReturn(List.of(d));

        var list = service.partnerList(user, org);
        assertThat(list.get(0).departures()).hasSize(1);
        assertThat(list.get(0).photos()).isEmpty();
    }
}
