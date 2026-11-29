package com.waylo.crmservice.controller;

import com.waylo.crmservice.dto.FavouriteDtos.FavouriteHotelResponse;
import com.waylo.crmservice.service.FavouriteService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class FavouriteControllerTest {

    private final FavouriteService service = mock(FavouriteService.class);
    private final FavouriteController controller = new FavouriteController(service);
    private final UUID me = UUID.randomUUID();
    private final UUID hotel = UUID.randomUUID();

    @Test
    void list_usesCallerIdOnly() {
        var item = new FavouriteHotelResponse(hotel, Instant.now());
        when(service.list(me)).thenReturn(List.of(item));
        var res = controller.list(me);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody().data()).containsExactly(item);
    }

    @Test
    void put_and_delete_return204() {
        assertThat(controller.add(me, hotel).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(controller.remove(me, hotel).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(service).add(me, hotel);
        verify(service).remove(me, hotel);
    }
}
