package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.FavouriteHotel;
import com.waylo.crmservice.exception.BusinessRuleException;
import com.waylo.crmservice.repository.FavouriteHotelRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class FavouriteServiceTest {

    private final FavouriteHotelRepository repo = mock(FavouriteHotelRepository.class);
    private final FavouriteService service = new FavouriteService(repo);
    private final UUID me = UUID.randomUUID();
    private final UUID hotel = UUID.randomUUID();

    @Test
    void add_savesNewFavourite() {
        when(repo.existsByCustomerIdAndHotelId(me, hotel)).thenReturn(false);
        when(repo.countByCustomerId(me)).thenReturn(5L);
        service.add(me, hotel);
        verify(repo).save(any(FavouriteHotel.class));
    }

    @Test
    void add_existingIsIdempotentEvenAtLimit() {
        when(repo.existsByCustomerIdAndHotelId(me, hotel)).thenReturn(true);
        when(repo.countByCustomerId(me)).thenReturn(200L);
        service.add(me, hotel);
        verify(repo, never()).save(any());
    }

    @Test
    void add_atLimit_422FavouritesLimit() {
        when(repo.existsByCustomerIdAndHotelId(me, hotel)).thenReturn(false);
        when(repo.countByCustomerId(me)).thenReturn(200L);
        assertThatThrownBy(() -> service.add(me, hotel))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("FAVOURITES_LIMIT"));
        verify(repo, never()).save(any());
    }

    @Test
    void remove_deletesOwnRowOnly() {
        service.remove(me, hotel);
        verify(repo).deleteByCustomerIdAndHotelId(me, hotel);
    }

    @Test
    void list_mapsRepositoryOrder() {
        Instant t1 = Instant.parse("2026-01-02T00:00:00Z");
        Instant t2 = Instant.parse("2026-01-01T00:00:00Z");
        UUID h2 = UUID.randomUUID();
        when(repo.findByCustomerIdOrderByCreatedAtDesc(me))
                .thenReturn(List.of(new FavouriteHotel(me, hotel, t1), new FavouriteHotel(me, h2, t2)));
        var out = service.list(me);
        assertThat(out).extracting(r -> r.hotelId()).containsExactly(hotel, h2);
        assertThat(out.get(0).createdAt()).isEqualTo(t1);
    }
}
