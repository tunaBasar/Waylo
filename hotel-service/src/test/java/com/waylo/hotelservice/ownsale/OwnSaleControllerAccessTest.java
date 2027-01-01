package com.waylo.hotelservice.ownsale;

import com.waylo.hotelservice.ownsale.OwnSaleDtos.OwnSaleRequest;
import com.waylo.hotelservice.security.HotelAccessGuard;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/** y6 (D133): the reception writes a phone booking with RESERVATION_REDEEM; taking it back stays ROOM_MANAGE. */
class OwnSaleControllerAccessTest {

    private final OwnSaleService service = mock(OwnSaleService.class);
    private final HotelAccessGuard guard = mock(HotelAccessGuard.class);
    private final OwnSaleController controller = new OwnSaleController(service, guard);
    private final UUID user = UUID.randomUUID();
    private final UUID hotel = UUID.randomUUID();

    @Test
    void createNeedsReservationRedeemNotRoomManage() {
        OwnSaleRequest req = new OwnSaleRequest(UUID.randomUUID(), LocalDate.now().plusDays(1), LocalDate.now().plusDays(2), 1, "Selma Aydın", null);
        controller.create(user, hotel, req);
        verify(guard).requireOwnSale(user, hotel); // RESERVATION_REDEEM + an ACTIVE company (ORG-SUSPEND)
        verify(guard, never()).requireRoomManage(any(), any());
        verify(service).create(eq(hotel), eq(user), eq(req));
    }

    @Test
    void cancelStillNeedsRoomManage() {
        UUID sale = UUID.randomUUID();
        controller.cancel(user, hotel, sale);
        verify(guard).requireRoomManage(user, hotel);
    }
}
