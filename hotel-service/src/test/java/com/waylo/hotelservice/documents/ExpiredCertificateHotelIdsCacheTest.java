package com.waylo.hotelservice.documents;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ExpiredCertificateHotelIdsCacheTest {

    private final HotelDocumentRepository documents = mock(HotelDocumentRepository.class);
    private final UUID hotel = UUID.randomUUID();

    @Test
    void usesTheIstanbulDateNotTheUtcDate() {
        // 22:30Z on 7 December is already 8 December in Istanbul.
        Clock clock = Clock.fixed(Instant.parse("2026-12-07T22:30:00Z"), ZoneOffset.UTC);
        when(documents.findHotelIdsWithOnlyExpiredApprovedTourism(LocalDate.of(2026, 12, 8))).thenReturn(List.of(hotel));
        ExpiredCertificateHotelIdsCache cache = new ExpiredCertificateHotelIdsCache(documents, clock);

        assertThat(cache.get()).isEmpty();
        cache.refresh();

        assertThat(cache.get()).containsExactly(hotel);
        assertThat(cache.isExpired(hotel)).isTrue();
        assertThat(cache.isExpired(UUID.randomUUID())).isFalse();
        assertThat(cache.isExpired(null)).isFalse();
    }

    @Test
    void readsNeverQueryTheRepository() {
        Clock clock = Clock.fixed(Instant.parse("2026-12-07T09:00:00Z"), ZoneOffset.UTC);
        ExpiredCertificateHotelIdsCache cache = new ExpiredCertificateHotelIdsCache(documents, clock);

        cache.get();
        cache.isExpired(hotel);

        verify(documents, never()).findHotelIdsWithOnlyExpiredApprovedTourism(any());
    }

    @Test
    void failedRefreshKeepsThePreviousSetAndFailsOpenBeforeTheFirstOne() {
        Clock clock = Clock.fixed(Instant.parse("2026-12-07T09:00:00Z"), ZoneOffset.UTC);
        ExpiredCertificateHotelIdsCache cache = new ExpiredCertificateHotelIdsCache(documents, clock);
        doThrow(new RuntimeException("db down")).when(documents).findHotelIdsWithOnlyExpiredApprovedTourism(any());

        cache.refresh();
        assertThat(cache.get()).isEmpty();

        org.mockito.Mockito.reset(documents);
        when(documents.findHotelIdsWithOnlyExpiredApprovedTourism(any())).thenReturn(List.of(hotel));
        cache.refresh();
        assertThat(cache.get()).containsExactly(hotel);

        org.mockito.Mockito.reset(documents);
        doThrow(new RuntimeException("db down")).when(documents).findHotelIdsWithOnlyExpiredApprovedTourism(any());
        cache.refresh();
        assertThat(cache.get()).containsExactly(hotel);
    }
}
