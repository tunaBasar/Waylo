package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** D150: payment asks the hotel of its escrow items; no money leaves package-booking. */
class InternalItemHotelsControllerTest {

    OrderItemRepository repo = mock(OrderItemRepository.class);
    InternalItemHotelsController controller = new InternalItemHotelsController(repo);

    @Test
    void hotelNameAndRoomNights() {
        OrderItem i = new OrderItem();
        UUID id = UUID.randomUUID(), hotel = UUID.randomUUID(), org = UUID.randomUUID();
        i.setId(id);
        i.setHotelId(hotel);
        i.setSupplierOrganizationId(org);
        i.setDescription("Zincir Kaş · Deluxe · 01.02-04.02");
        i.setCheckIn(LocalDate.of(2027, 2, 1));
        i.setCheckOut(LocalDate.of(2027, 2, 4));
        i.setQuantity(2);
        when(repo.findAllById(List.of(id))).thenReturn(List.of(i));

        var r = controller.itemHotels(new InternalItemHotelsController.ItemIdsRequest(List.of(id))).getBody().data();

        assertThat(r).containsExactly(new InternalItemHotelsController.ItemHotel(id, org, hotel, "Zincir Kaş", 6));
    }

    @Test
    void notAHotelItem_noNights_andTooManyIdsRefused() {
        OrderItem car = new OrderItem();
        car.setId(UUID.randomUUID());
        car.setDescription("Araç");
        assertThat(InternalItemHotelsController.of(car).nights()).isNull();
        assertThat(InternalItemHotelsController.of(car).hotelName()).isNull();

        List<UUID> many = Collections.nCopies(InternalItemHotelsController.MAX_IDS + 1, UUID.randomUUID());
        assertThatThrownBy(() -> controller.itemHotels(new InternalItemHotelsController.ItemIdsRequest(many)))
                .isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(repo);
    }
}
