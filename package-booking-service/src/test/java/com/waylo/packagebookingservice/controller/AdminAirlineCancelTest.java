package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.service.AdminOrderService;
import com.waylo.packagebookingservice.service.FlightCarrierCancelService;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** FLIGHT-AGENT-CONTRACT.md 1.4: admin "Havayolu iptal etti" action, ADMIN only. */
class AdminAirlineCancelTest {

    private final FlightCarrierCancelService cancel = mock(FlightCarrierCancelService.class);
    private final AdminOrderController controller = new AdminOrderController(mock(AdminOrderService.class), cancel);

    @Test
    void adminRefundsFlightAndFee() {
        UUID id = UUID.randomUUID();
        controller.airlineCancel("ADMIN", id, new AdminOrderController.AirlineCancelRequest(" TK100 ", null));
        verify(cancel).cancel(eq(id), eq("TK100"), org.mockito.ArgumentMatchers.contains("havayolu taraf\u0131ndan iptal"));
    }

    @Test
    void emptyBodyMeansEveryFlightItem() {
        UUID id = UUID.randomUUID();
        controller.airlineCancel("ADMIN", id, null);
        verify(cancel).cancel(eq(id), isNull(), any());
    }

    @Test
    void customerIsRejected() {
        assertThatThrownBy(() -> controller.airlineCancel("CUSTOMER", UUID.randomUUID(), null)).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(cancel);
    }
}
