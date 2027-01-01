package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.AuthAccessClient;
import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.domain.Vertical;
import com.waylo.paymentservice.exception.AccessDeniedException;
import com.waylo.paymentservice.exception.BadRequestException;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class PartnerEarningsServiceTest {

    EscrowItemRepository repo = mock(EscrowItemRepository.class);
    AuthAccessClient auth = mock(AuthAccessClient.class);
    ItemHotels itemHotels = mock(ItemHotels.class);
    PartnerEarningsService service = new PartnerEarningsService(repo, auth, itemHotels);
    UUID user = UUID.randomUUID();
    UUID org = UUID.randomUUID();

    private EscrowItem item(EscrowStatus status, String supplier) {
        EscrowItem e = new EscrowItem();
        e.setOrderItemId(UUID.randomUUID());
        e.setVertical(Vertical.CAR);
        e.setGrossAmount(new BigDecimal("100.00"));
        e.setCommissionAmount(new BigDecimal("10.00"));
        e.setSupplierAmount(new BigDecimal(supplier));
        e.setCurrency("TRY");
        e.setStatus(status);
        return e;
    }

    @Test
    void withoutARangeTheLast90Days_aChosenYearIsComplete_moreIsRefused() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("ORGANIZATION_OWNER")));
        when(repo.findForSupplier(eq(org), any(), any())).thenReturn(List.of());
        java.time.LocalDate today = java.time.LocalDate.now(java.time.ZoneOffset.UTC);

        service.earnings(user, org, null, null);
        verify(repo).findForSupplier(org, today.minusDays(89).atStartOfDay(java.time.ZoneOffset.UTC).toInstant(),
                today.plusDays(1).atStartOfDay(java.time.ZoneOffset.UTC).toInstant());

        java.time.LocalDate to = java.time.LocalDate.of(2026, 12, 31);
        service.earnings(user, org, to.minusDays(365), to);
        verify(repo).findForSupplier(org, to.minusDays(365).atStartOfDay(java.time.ZoneOffset.UTC).toInstant(),
                to.plusDays(1).atStartOfDay(java.time.ZoneOffset.UTC).toInstant());

        assertThatThrownBy(() -> service.earnings(user, org, to.minusDays(366), to))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("366 gün");
        assertThatThrownBy(() -> service.earnings(user, org, to, to.minusDays(1)))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void member_getsRowsAndTotalsPerState() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("ORGANIZATION_OWNER")));
        when(repo.findForSupplier(eq(org), any(), any())).thenReturn(List.of(
                item(EscrowStatus.HELD, "90.00"), item(EscrowStatus.HELD, "50.00"),
                item(EscrowStatus.RELEASED, "90.00"), item(EscrowStatus.REFUNDED, "90.00")));

        var r = service.earnings(user, org, null, null);

        assertThat(r.items()).hasSize(4);
        assertThat(r.totals().held()).isEqualByComparingTo("140.00");
        assertThat(r.totals().released()).isEqualByComparingTo("90.00");
        assertThat(r.totals().refunded()).isEqualByComparingTo("90.00");
    }

    @Test
    void partnerNetIsAfterWithholdingAndTotalWithholdingSkipsRefunds() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("ORGANIZATION_OWNER")));
        EscrowItem held = item(EscrowStatus.HELD, "89.00");
        held.setWithholdingTaxAmount(new BigDecimal("1.00"));
        EscrowItem released = item(EscrowStatus.RELEASED, "89.17");
        released.setWithholdingTaxAmount(new BigDecimal("0.83"));
        EscrowItem refunded = item(EscrowStatus.REFUNDED, "89.00");
        refunded.setWithholdingTaxAmount(new BigDecimal("1.00"));
        when(repo.findForSupplier(eq(org), any(), any())).thenReturn(List.of(held, released, refunded));

        var r = service.earnings(user, org, null, null);

        assertThat(r.items().get(0).partnerNet()).isEqualByComparingTo("89.00");
        assertThat(r.items().get(0).withholdingTaxAmount()).isEqualByComparingTo("1.00");
        assertThat(r.totalsByCurrency().get(0).totalWithholdingTax()).isEqualByComparingTo("1.83");
    }

    @Test
    void nonMember_denied_andNothingQueried() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(false, List.of()));
        assertThatThrownBy(() -> service.earnings(user, org, null, null)).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(repo);
    }

    @Test
    void twoCurrencies_giveOneTotalsRowEach_andNoSingleCurrencyFields() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("ORGANIZATION_OWNER")));
        EscrowItem eur = item(EscrowStatus.RELEASED, "50.00");
        eur.setCurrency("EUR");
        when(repo.findForSupplier(eq(org), any(), any())).thenReturn(List.of(item(EscrowStatus.RELEASED, "90.00"), eur, item(EscrowStatus.HELD, "10.00")));

        var r = service.earnings(user, org, null, null);

        assertThat(r.currency()).isNull();
        assertThat(r.totals()).isNull();
        assertThat(r.totalsByCurrency()).hasSize(2);
        var tryTotals = r.totalsByCurrency().stream().filter(t -> t.currency().equals("TRY")).findFirst().orElseThrow();
        var eurTotals = r.totalsByCurrency().stream().filter(t -> t.currency().equals("EUR")).findFirst().orElseThrow();
        assertThat(tryTotals.released()).isEqualByComparingTo("90.00");
        assertThat(tryTotals.held()).isEqualByComparingTo("10.00");
        assertThat(eurTotals.released()).isEqualByComparingTo("50.00");
    }

    @Test
    void singleCurrency_keepsCurrencyAndTotalsForBackwardCompatibility() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        when(repo.findForSupplier(eq(org), any(), any())).thenReturn(List.of(item(EscrowStatus.RELEASED, "90.00")));

        var r = service.earnings(user, org, null, null);

        assertThat(r.currency()).isEqualTo("TRY");
        assertThat(r.totals().released()).isEqualByComparingTo("90.00");
        assertThat(r.totalsByCurrency()).hasSize(1);
    }

    private void allowed() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("ORGANIZATION_OWNER")));
    }

    @Test
    void refundedItem_owesNothing_butKeepsTheSaleValues() {
        allowed();
        EscrowItem refunded = item(EscrowStatus.REFUNDED, "1367.50");
        refunded.setSettlementReason("CANCEL_REFUND");
        when(repo.findForSupplier(eq(org), any(), any())).thenReturn(List.of(refunded));

        var row = service.earnings(user, org, null, null).items().get(0);

        assertThat(row.wayloPayableAmount()).isEqualByComparingTo("0");
        assertThat(row.partnerNet()).isEqualByComparingTo("1367.50");
        assertThat(row.commission()).isEqualByComparingTo("10.00");
    }

    @Test
    void openTicketItem_owesNothing_andReleasedOneStillDoes() {
        allowed();
        EscrowItem openTicket = item(EscrowStatus.RELEASED, "90.00");
        openTicket.setSettlementReason("CANCEL_OPEN_TICKET");
        EscrowItem released = item(EscrowStatus.RELEASED, "90.00");
        released.setProviderSettledAmount(new BigDecimal("80.00"));
        when(repo.findForSupplier(eq(org), any(), any())).thenReturn(List.of(openTicket, released));

        var r = service.earnings(user, org, null, null);

        assertThat(r.items().get(0).wayloPayableAmount()).isEqualByComparingTo("0");
        assertThat(r.items().get(1).wayloPayableAmount()).isEqualByComparingTo("10.00");
        assertThat(r.totals().released()).isEqualByComparingTo("90.00");
    }

    @Test
    void eachRowCarriesItsOwnCommissionRateSnapshot() {
        allowed();
        EscrowItem bus = item(EscrowStatus.HELD, "92.00");
        bus.setCommissionRate(new BigDecimal("0.0800"));
        EscrowItem hotel = item(EscrowStatus.HELD, "88.00");
        hotel.setCommissionRate(new BigDecimal("0.1200"));
        when(repo.findForSupplier(eq(org), any(), any())).thenReturn(List.of(bus, hotel));

        var r = service.earnings(user, org, null, null);

        assertThat(r.items().get(0).commissionRate()).isEqualByComparingTo("0.08");
        assertThat(r.items().get(1).commissionRate()).isEqualByComparingTo("0.12");
    }

    @Test
    void d148_managerOfOneHotel_readsNoCompanyEarnings() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_MANAGER"), false,
                List.of(UUID.randomUUID())));
        assertThatThrownBy(() -> service.earnings(user, org, null, null))
                .isInstanceOf(AccessDeniedException.class);
    }
}
