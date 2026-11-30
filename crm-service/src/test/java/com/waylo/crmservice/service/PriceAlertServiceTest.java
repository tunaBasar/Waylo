package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.PriceAlert;
import com.waylo.crmservice.dto.PriceAlertDtos.CreateResult;
import com.waylo.crmservice.dto.PriceAlertDtos.PriceAlertRequest;
import com.waylo.crmservice.dto.PriceAlertDtos.PriceAlertResponse;
import com.waylo.crmservice.exception.BusinessRuleException;
import com.waylo.crmservice.exception.InvalidRequestException;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.repository.PriceAlertRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class PriceAlertServiceTest {

    private final PriceAlertRepository repo = mock(PriceAlertRepository.class);
    private final FareLookup fares = mock(FareLookup.class);
    private final PriceAlertService service = new PriceAlertService(repo, fares);
    private final UUID me = UUID.randomUUID();
    private final LocalDate today = LocalDate.now(PriceAlertService.ISTANBUL);
    private final LocalDate date = today.plusDays(12);

    private void saveReturnsArgument() {
        when(repo.save(any(PriceAlert.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private void fare(String price) {
        when(fares.current(any(), any(), any(), any(), anyInt()))
                .thenReturn(FareLookup.Quote.ok(price == null ? null : new BigDecimal(price), "TRY"));
    }

    private static PriceAlertRequest flight(String from, String to, String date, Integer adults) {
        return new PriceAlertRequest("FLIGHT", from, to, date, adults);
    }

    private void assertInvalid(PriceAlertRequest req) {
        assertThatThrownBy(() -> service.create(me, req))
                .isInstanceOfSatisfying(InvalidRequestException.class, e -> assertThat(e.getCode()).isEqualTo("PRICE_ALERT_INVALID"));
        verify(repo, never()).save(any());
    }

    @Test
    void create_flight_normalisesAndStoresBaselineFromTheClient() {
        saveReturnsArgument();
        fare("1650");
        CreateResult r = service.create(me, flight(" ist ", "ayt", date.toString(), 2));

        assertThat(r.created()).isTrue();
        ArgumentCaptor<PriceAlert> c = ArgumentCaptor.forClass(PriceAlert.class);
        verify(repo).save(c.capture());
        PriceAlert a = c.getValue();
        assertThat(a.getCustomerId()).isEqualTo(me);
        assertThat(a.getOrigin()).isEqualTo("IST");
        assertThat(a.getDestination()).isEqualTo("AYT");
        assertThat(a.getOriginKey()).isEqualTo("ist");
        assertThat(a.getDestinationKey()).isEqualTo("ayt");
        assertThat(a.getAdults()).isEqualTo(2);
        assertThat(a.getTravelDate()).isEqualTo(date);
        assertThat(a.getStatus()).isEqualTo(PriceAlert.Status.ACTIVE);
        assertThat(a.getBaselinePrice()).isEqualByComparingTo("1650.00");
        assertThat(a.getLastPrice()).isEqualByComparingTo("1650.00");
        assertThat(a.getCurrency()).isEqualTo("TRY");
        assertThat(r.alert().vertical()).isEqualTo("FLIGHT");
        verify(fares).current(PriceAlert.Vertical.FLIGHT, "IST", "AYT", date, 2);
    }

    @Test
    void create_bus_keepsCityAsTypedAndFoldsTheKey() {
        saveReturnsArgument();
        fare("450");
        service.create(me, new PriceAlertRequest("bus", "  İstanbul ", "Çanakkale", date.toString(), null));
        ArgumentCaptor<PriceAlert> c = ArgumentCaptor.forClass(PriceAlert.class);
        verify(repo).save(c.capture());
        assertThat(c.getValue().getOrigin()).isEqualTo("İstanbul");
        assertThat(c.getValue().getOriginKey()).isEqualTo("istanbul");
        assertThat(c.getValue().getDestinationKey()).isEqualTo("canakkale");
        assertThat(c.getValue().getAdults()).isEqualTo(1);
        assertThat(c.getValue().getVertical()).isEqualTo(PriceAlert.Vertical.BUS);
    }

    @Test
    void create_clientFailure_nullBaseline() {
        saveReturnsArgument();
        when(fares.current(any(), any(), any(), any(), anyInt()))
                .thenReturn(new FareLookup.Quote(FareLookup.Kind.UNAVAILABLE, null, null));
        CreateResult r = service.create(me, flight("IST", "AYT", date.toString(), 1));
        assertThat(r.created()).isTrue();
        assertThat(r.alert().baselinePrice()).isNull();
        assertThat(r.alert().lastPrice()).isNull();
        assertThat(r.alert().lastCheckedAt()).isNull();
    }

    @Test
    void create_sameKeyAgain_returnsExistingWithoutSaving() {
        PriceAlert existing = new PriceAlert(me, PriceAlert.Vertical.FLIGHT, "IST", "AYT", "ist", "ayt", date, 1, Instant.now());
        when(repo.findByCustomerIdAndVerticalAndOriginKeyAndDestinationKeyAndTravelDateAndAdults(
                me, PriceAlert.Vertical.FLIGHT, "ist", "ayt", date, 1)).thenReturn(Optional.of(existing));
        when(repo.countByCustomerIdAndStatus(me, PriceAlert.Status.ACTIVE)).thenReturn(10L);

        CreateResult r = service.create(me, flight("ist", "AYT", date.toString(), null));

        assertThat(r.created()).isFalse();
        assertThat(r.alert().id()).isEqualTo(existing.getId());
        verify(repo, never()).save(any());
        verifyNoInteractions(fares);
    }

    @Test
    void create_sameKeyExpired_isNotRevived() {
        PriceAlert existing = new PriceAlert(me, PriceAlert.Vertical.FLIGHT, "IST", "AYT", "ist", "ayt", date, 1, Instant.now());
        existing.setStatus(PriceAlert.Status.EXPIRED);
        when(repo.findByCustomerIdAndVerticalAndOriginKeyAndDestinationKeyAndTravelDateAndAdults(
                any(), any(), any(), any(), any(), anyInt())).thenReturn(Optional.of(existing));
        assertInvalid(flight("IST", "AYT", date.toString(), 1));
    }

    @Test void invalid_unknownVertical() { assertInvalid(new PriceAlertRequest("TRAIN", "IST", "AYT", date.toString(), 1)); }
    @Test void invalid_missingVertical() { assertInvalid(new PriceAlertRequest(null, "IST", "AYT", date.toString(), 1)); }
    @Test void invalid_blankOrigin() { assertInvalid(flight("  ", "AYT", date.toString(), 1)); }
    @Test void invalid_missingDestination() { assertInvalid(flight("IST", null, date.toString(), 1)); }
    @Test void invalid_flightNotIata() { assertInvalid(flight("ISTA", "AYT", date.toString(), 1)); }
    @Test void invalid_samePlacesFlight() { assertInvalid(flight("ist", " IST", date.toString(), 1)); }
    @Test void invalid_samePlacesBusFolded() { assertInvalid(new PriceAlertRequest("BUS", "İzmir", "izmir", date.toString(), 1)); }
    @Test void invalid_flightAdultsZero() { assertInvalid(flight("IST", "AYT", date.toString(), 0)); }
    @Test void invalid_flightAdultsTen() { assertInvalid(flight("IST", "AYT", date.toString(), 10)); }
    @Test void invalid_busAdultsTwo() { assertInvalid(new PriceAlertRequest("BUS", "Ankara", "İzmir", date.toString(), 2)); }
    @Test void invalid_dateYesterday() { assertInvalid(flight("IST", "AYT", today.minusDays(1).toString(), 1)); }
    @Test void invalid_dateTooFar() { assertInvalid(flight("IST", "AYT", today.plusDays(331).toString(), 1)); }
    @Test void invalid_dateMalformed() { assertInvalid(flight("IST", "AYT", "12.12.2026", 1)); }
    @Test void invalid_dateMissing() { assertInvalid(flight("IST", "AYT", null, 1)); }

    @Test
    void valid_edges_todayAnd330DaysAndNineAdults() {
        saveReturnsArgument();
        fare(null);
        assertThat(service.create(me, flight("IST", "AYT", today.toString(), 9)).created()).isTrue();
        assertThat(service.create(me, flight("IST", "AYT", today.plusDays(330).toString(), 1)).created()).isTrue();
    }

    @Test
    void create_tenActive_422Limit() {
        when(repo.countByCustomerIdAndStatus(me, PriceAlert.Status.ACTIVE)).thenReturn(10L);
        assertThatThrownBy(() -> service.create(me, flight("IST", "AYT", date.toString(), 1)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("PRICE_ALERT_LIMIT"));
        verify(repo, never()).save(any());
    }

    @Test
    void list_activeByTravelDateThenRecentExpired() {
        PriceAlert late = alert(today.plusDays(40), PriceAlert.Status.ACTIVE);
        PriceAlert soon = alert(today.plusDays(3), PriceAlert.Status.ACTIVE);
        PriceAlert expiredRecent = alert(today.minusDays(2), PriceAlert.Status.EXPIRED);
        PriceAlert expiredOlder = alert(today.minusDays(20), PriceAlert.Status.EXPIRED);
        PriceAlert expiredOld = alert(today.minusDays(31), PriceAlert.Status.EXPIRED);
        when(repo.findByCustomerId(me)).thenReturn(List.of(expiredOlder, late, expiredOld, soon, expiredRecent));

        List<UUID> ids = service.list(me).stream().map(PriceAlertResponse::id).toList();

        assertThat(ids).containsExactly(soon.getId(), late.getId(), expiredRecent.getId(), expiredOlder.getId());
    }

    @Test
    void delete_own_deletes() {
        UUID id = UUID.randomUUID();
        when(repo.deleteByIdAndCustomerId(id, me)).thenReturn(1L);
        service.delete(me, id);
        verify(repo).deleteByIdAndCustomerId(id, me);
    }

    @Test
    void delete_foreignOrUnknown_404() {
        UUID id = UUID.randomUUID();
        when(repo.deleteByIdAndCustomerId(eq(id), eq(me))).thenReturn(0L);
        assertThatThrownBy(() -> service.delete(me, id)).isInstanceOf(ResourceNotFoundException.class);
    }

    private PriceAlert alert(LocalDate d, PriceAlert.Status status) {
        PriceAlert a = new PriceAlert(me, PriceAlert.Vertical.FLIGHT, "IST", "AYT", "ist", "ayt", d, 1, Instant.now());
        a.setStatus(status);
        return a;
    }
}
