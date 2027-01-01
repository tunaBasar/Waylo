package com.waylo.hotelservice.controller;

import com.waylo.hotelservice.client.AccessDecision;
import com.waylo.hotelservice.dto.ReviewResponse;
import com.waylo.hotelservice.exception.AccessDeniedException;
import com.waylo.hotelservice.security.HotelAccessGuard;
import com.waylo.hotelservice.service.ReviewService;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.*;

/** authz 01.01: the partner review list of a chain follows the D148 hotel scope of the caller. */
class ReviewControllerScopeTest {

    final ReviewService service = mock(ReviewService.class);
    final HotelAccessGuard guard = mock(HotelAccessGuard.class);
    final ReviewController controller = new ReviewController(service, guard);
    final UUID user = UUID.randomUUID(), org = UUID.randomUUID(), hotelA = UUID.randomUUID();
    final ReviewResponse.Page empty = new ReviewResponse.Page(List.of(), 0, 20, 0, null, 0);

    @Test
    void staffOfHotelAGetsTheReviewsOfAOnly() {
        when(guard.readDecision(user, "PARTNER", org)).thenReturn(new AccessDecision(true, List.of("HOTEL_STAFF"), false, List.of(hotelA)));
        when(service.listForOrganization(eq(org), eq(List.of(hotelA)), anyInt(), anyInt())).thenReturn(empty);
        controller.partnerList(user, "PARTNER", org, 0, 20);
        verify(service).listForOrganization(org, List.of(hotelA), 0, 20);
    }

    @Test
    void theOwnerGetsEveryHotel() {
        when(guard.readDecision(user, "PARTNER", org)).thenReturn(new AccessDecision(true, List.of("ORGANIZATION_OWNER"), true, List.of()));
        when(service.listForOrganization(eq(org), isNull(), anyInt(), anyInt())).thenReturn(empty);
        controller.partnerList(user, "PARTNER", org, 0, 20);
        verify(service).listForOrganization(org, null, 0, 20);
    }

    @Test
    void anOldAnswerGivesAHotelRoleNothing() {
        when(guard.readDecision(user, "PARTNER", org)).thenReturn(new AccessDecision(true, List.of("HOTEL_MANAGER")));
        when(service.listForOrganization(eq(org), eq(List.of()), anyInt(), anyInt())).thenReturn(empty);
        controller.partnerList(user, "PARTNER", org, 0, 20);
        verify(service).listForOrganization(org, List.of(), 0, 20);
    }

    @Test
    void aStrangerIsRefused() {
        when(guard.readDecision(user, "PARTNER", org)).thenReturn(null);
        assertThatThrownBy(() -> controller.partnerList(user, "PARTNER", org, 0, 20)).isInstanceOf(AccessDeniedException.class);
    }
}
