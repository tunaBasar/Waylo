package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.dto.PartnerOrderItemResponse;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthorizationUnavailableException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.*;

class PartnerOrderServiceTest {

    private final OrderItemRepository repo = mock(OrderItemRepository.class);
    private final AuthAccessClient auth = mock(AuthAccessClient.class);
    private final PartnerOrderService service = new PartnerOrderService(repo, auth);

    private final UUID user = UUID.randomUUID();
    private final UUID org = UUID.randomUUID();
    private final UUID otherOrg = UUID.randomUUID();

    private PartnerOrderItemResponse row() {
        return new PartnerOrderItemResponse(UUID.randomUUID(), UUID.randomUUID(), "CONFIRMED", Instant.now(),
                "Deluxe room", new BigDecimal("200.00"), "USD", UUID.randomUUID(), null, null,
                "HOTEL", LocalDate.of(2026, 1, 2), LocalDate.of(2026, 1, 4), null, null, "ACTIVE", null, null, null, 0L, null, null, null, null);
    }

    @Test
    void packageSale_carriesPackageIdAndTitle_andNormalSaleCarriesNulls() {
        UUID pkg = UUID.randomUUID();
        var sold = new PartnerOrderItemResponse(UUID.randomUUID(), UUID.randomUUID(), "CONFIRMED", Instant.now(),
                "Deluxe room", new BigDecimal("200.00"), "TRY", UUID.randomUUID(), null, null,
                "HOTEL", LocalDate.of(2026, 1, 2), LocalDate.of(2026, 1, 4), null, null, "ACTIVE", null, null, null, 0L, 2, 0,
                pkg, "Bodrum kaçamağı");
        when(auth.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        when(repo.findPartnerItems(any(), any(), any(), any(), anyBoolean(), any(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(sold, row()), PageRequest.of(0, 20), 2));

        var page = service.list(user, org, null, null, null, 0, 20);

        assertThat(page.items().get(0).curatedPackageId()).isEqualTo(pkg);
        assertThat(page.items().get(0).curatedPackageTitle()).isEqualTo("Bodrum kaçamağı");
        assertThat(page.items().get(1).curatedPackageId()).isNull();
        assertThat(page.items().get(1).curatedPackageTitle()).isNull();
        String json = JsonMapper.builder().build().writeValueAsString(sold);
        assertThat(json).contains("\"curatedPackageId\":\"" + pkg + "\"", "\"curatedPackageTitle\":\"Bodrum kaçamağı\"");
    }

    @Test
    void d148_hotelStaffOfHotelA_queriesHotelAOnly() {
        UUID hotelA = UUID.randomUUID();
        when(auth.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_STAFF"), false, List.of(hotelA)));
        when(repo.findPartnerItems(any(), any(), any(), any(), anyBoolean(), any(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(), PageRequest.of(0, 20), 0));
        service.list(user, org, null, null, null, 0, 20);
        verify(repo).findPartnerItems(eq(org), any(), any(), any(), eq(false), eq(List.of(hotelA)), any(Pageable.class));
    }

    @Test
    void member_seesOwnOrgItemsOnly() {
        when(auth.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_STAFF"), true, List.of()));
        when(repo.findPartnerItems(eq(org), eq(List.of(OrderStatus.CONFIRMED)), any(), any(), anyBoolean(), any(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(row()), PageRequest.of(0, 20), 1));

        var page = service.list(user, org, OrderStatus.CONFIRMED, LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 31), 0, 20);

        assertThat(page.items()).hasSize(1);
        assertThat(page.total()).isEqualTo(1);
        verify(repo).findPartnerItems(eq(org), eq(List.of(OrderStatus.CONFIRMED)),
                eq(Instant.parse("2026-01-01T00:00:00Z")), eq(Instant.parse("2026-02-01T00:00:00Z")), eq(true), any(), any(Pageable.class));
        verify(repo, never()).findPartnerItems(eq(otherOrg), any(), any(), any(), anyBoolean(), any(), any());
    }

    @Test
    void amountsOnlyWithFinanceRead() {
        when(auth.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        when(repo.findPartnerItems(any(), any(), any(), any(), anyBoolean(), any(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(row()), PageRequest.of(0, 20), 1));

        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(false, List.of()));
        var staff = service.list(user, org, null, null, null, 0, 20).items().get(0);
        assertThat(staff.amount()).isNull();
        assertThat(staff.refundAmount()).isNull();
        assertThat(staff.description()).isEqualTo("Deluxe room");

        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        assertThat(service.list(user, org, null, null, null, 0, 20).items().get(0).amount()).isEqualByComparingTo("200.00");
    }

    @Test
    void otherOrgOrNonMember_isForbidden_andNothingQueried() {
        when(auth.check(user, otherOrg, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(false, List.of()));
        assertThatThrownBy(() -> service.list(user, otherOrg, null, null, null, 0, 20))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(repo);
    }

    @Test
    void nullDecision_isForbidden() {
        assertThatThrownBy(() -> service.list(user, org, null, null, null, 0, 20))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(repo);
    }

    @Test
    void authDown_failsClosed() {
        when(auth.check(any(), any(), any())).thenThrow(new RuntimeException("connection refused"));
        assertThatThrownBy(() -> service.list(user, org, null, null, null, 0, 20))
                .isInstanceOf(AuthorizationUnavailableException.class);
        verifyNoInteractions(repo);
    }

    @Test
    void missingUser_isUnauthenticated() {
        assertThatThrownBy(() -> service.list(null, org, null, null, null, 0, 20))
                .isInstanceOf(com.waylo.packagebookingservice.exception.AuthenticationRequiredException.class);
        verifyNoInteractions(auth, repo);
    }

    @Test
    void pageSizeCappedAt100() {
        when(auth.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        when(repo.findPartnerItems(any(), any(), any(), any(), anyBoolean(), any(), any(Pageable.class))).thenReturn(new PageImpl<>(List.of()));
        service.list(user, org, null, null, null, -3, 5000);
        var captor = ArgumentCaptor.forClass(Pageable.class);
        verify(repo).findPartnerItems(any(), any(), any(), any(), anyBoolean(), any(), captor.capture());
        assertThat(captor.getValue().getPageSize()).isEqualTo(100);
        assertThat(captor.getValue().getPageNumber()).isZero();
    }

    @Test
    void responseJson_hasNoPiiFields() {
        String json = JsonMapper.builder().build().writeValueAsString(row()).toLowerCase();
        for (String forbidden : new String[]{"email", "phone", "customer", "passport", "payment", "notes", "username"}) {
            assertThat(json).doesNotContain(forbidden);
        }
        assertThat(json).contains("fulfillmentref", "amount", "currency", "description", "orderstatus");
    }
}
