package com.waylo.packagebookingservice.arrivals;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** D133: the reception reads with RESERVATION_READ, one query per list, the name search is case-insensitive in Turkish. */
class HotelArrivalServiceTest {

    private final HotelArrivalRepository repo = mock(HotelArrivalRepository.class);
    private final AuthAccessClient access = mock(AuthAccessClient.class);
    private final com.waylo.packagebookingservice.client.CrmClient crm = mock(com.waylo.packagebookingservice.client.CrmClient.class);
    private final HotelArrivalService service = new HotelArrivalService(repo, access, crm);
    private final UUID user = UUID.randomUUID(), org = UUID.randomUUID(), hotel = UUID.randomUUID();
    private final LocalDate day = LocalDate.of(2027, 1, 20);

    @AfterEach
    void clear() { com.waylo.packagebookingservice.tenant.TenantContext.clear(); }

    @Test
    void staffReadsArrivals_oneQuery_searchLowercasedTurkish() {
        when(access.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_STAFF"), false, List.of(hotel)));
        when(repo.find(eq(org), eq(hotel), eq("ARRIVING"), eq(day), eq("%ışık%"), any(Pageable.class))).thenReturn(new PageImpl<>(List.of()));

        service.list(user, org, hotel, "ARRIVING", day, " IŞIK ", 0, 500);

        var pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(repo, times(1)).find(any(), any(), any(), any(), any(), pageable.capture());
        assertThat(pageable.getValue().getPageSize()).isEqualTo(HotelArrivalService.MAX_SIZE);
    }

    @Test
    void noReservationRead_noRows_andAnUnknownListIsRefused() {
        when(access.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(false, List.of()));
        assertThatThrownBy(() -> service.list(user, org, hotel, "IN_HOUSE", day, null, 0, 50)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> service.list(user, org, hotel, "ALL", day, null, 0, 50)).isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(repo);
    }

    @Test
    void d148_receptionOfHotelA_cannotReadHotelB_norWithAnOldAuthAnswer() {
        UUID other = UUID.randomUUID();
        when(access.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_STAFF"), false, List.of(other)));
        assertThatThrownBy(() -> service.list(user, org, hotel, "ARRIVING", day, null, 0, 50)).isInstanceOf(AccessDeniedException.class);
        // auth before D148 (no scope field): a hotel role fails closed, the owner keeps every hotel
        when(access.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_STAFF")));
        assertThatThrownBy(() -> service.list(user, org, hotel, "ARRIVING", day, null, 0, 50)).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(repo);
        when(access.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("ORGANIZATION_OWNER")));
        when(repo.find(any(), any(), any(), any(), any(), any(Pageable.class))).thenReturn(new PageImpl<>(List.of()));
        service.list(user, org, hotel, "ARRIVING", day, null, 0, 50);
        verify(repo).find(eq(org), eq(hotel), any(), any(), any(), any(Pageable.class));
    }

    private HotelArrivalRow row(String first, UUID customer) {
        return new HotelArrivalRow(UUID.randomUUID(), UUID.randomUUID(), "Otel · Standart", day, day.plusDays(1), first, null,
                2, 0, 1, null, "ISSUED", null, customer);
    }

    @Test
    void y6_noGuestNameInTheOrder_showsTheCustomersName_oneCrmCall_namedRowsUntouched() {
        UUID c1 = UUID.randomUUID(), c2 = UUID.randomUUID();
        when(crm.displayNames(any())).thenReturn(new com.waylo.packagebookingservice.client.CrmClient.Envelope<>(true,
                java.util.Map.of(c1.toString(), "Barış K."), null));
        List<HotelArrivalRow> out = service.withBookers(List.of(row(null, c1), row("Ece", c2), row(" ", c1)));
        assertThat(out.get(0).bookerName()).isEqualTo("Barış K.");
        assertThat(out.get(1).bookerName()).isNull();
        assertThat(out.get(2).bookerName()).isEqualTo("Barış K.");
        verify(crm, times(1)).displayNames(c1.toString());
    }

    @Test
    void y6_crmDown_listStillLoadsWithoutBookerNames() {
        when(crm.displayNames(any())).thenThrow(new RuntimeException("down"));
        List<HotelArrivalRow> out = service.withBookers(List.of(row(null, UUID.randomUUID())));
        assertThat(out.get(0).bookerName()).isNull();
    }

    @Test
    void y6_customerIdIsNotSerialized() throws Exception {
        String json = new tools.jackson.databind.ObjectMapper().writeValueAsString(row(null, UUID.randomUUID()).withBooker("Barış K."));
        assertThat(json).doesNotContain("customerId").contains("\"bookerName\":\"Barış K.\"");
    }
}
