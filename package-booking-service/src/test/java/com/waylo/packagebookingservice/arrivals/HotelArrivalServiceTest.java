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
    private final HotelArrivalService service = new HotelArrivalService(repo, access);
    private final UUID user = UUID.randomUUID(), org = UUID.randomUUID(), hotel = UUID.randomUUID();
    private final LocalDate day = LocalDate.of(2027, 1, 20);

    @AfterEach
    void clear() { com.waylo.packagebookingservice.tenant.TenantContext.clear(); }

    @Test
    void staffReadsArrivals_oneQuery_searchLowercasedTurkish() {
        when(access.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_STAFF")));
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
}
