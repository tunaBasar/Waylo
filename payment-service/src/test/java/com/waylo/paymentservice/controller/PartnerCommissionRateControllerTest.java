package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.client.AuthAccessClient;
import com.waylo.paymentservice.domain.CommissionRate;
import com.waylo.paymentservice.domain.Vertical;
import com.waylo.paymentservice.exception.AccessDeniedException;
import com.waylo.paymentservice.exception.AuthenticationRequiredException;
import com.waylo.paymentservice.repository.CommissionRateRepository;
import com.waylo.paymentservice.service.CommissionService;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** PERSONA-FIXES-CONTRACT 1.3: GET /api/partner/organizations/{id}/commission-rates. */
class PartnerCommissionRateControllerTest {

    CommissionRateRepository repo = mock(CommissionRateRepository.class);
    AuthAccessClient auth = mock(AuthAccessClient.class);
    PartnerCommissionRateController controller = new PartnerCommissionRateController(new CommissionService(repo), auth);
    UUID user = UUID.randomUUID();
    UUID org = UUID.randomUUID();
    Instant since = Instant.parse("2026-11-01T00:00:00Z");

    private static CommissionRate rate(String r, UUID orgId, Instant from) {
        CommissionRate c = new CommissionRate();
        c.setRate(new BigDecimal(r));
        c.setSupplierOrganizationId(orgId);
        c.setValidFrom(from);
        return c;
    }

    @Test
    void foreignOrganization_is403_andNoRateIsRead() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(false, List.of()));
        assertThatThrownBy(() -> controller.rates(user, org, List.of(Vertical.HOTEL))).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> controller.rates(null, org, null)).isInstanceOf(AuthenticationRequiredException.class);
        verifyNoInteractions(repo);
    }

    @Test
    void member_getsTheDefaultRate() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("ORGANIZATION_OWNER")));
        when(repo.findFirstByVerticalAndSupplierOrganizationIdAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(eq(Vertical.HOTEL), eq(org), any()))
                .thenReturn(Optional.empty());
        when(repo.findFirstByVerticalAndSupplierOrganizationIdIsNullAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(eq(Vertical.HOTEL), any()))
                .thenReturn(Optional.of(rate("0.1000", null, since)));

        var list = controller.rates(user, org, List.of(Vertical.HOTEL)).getBody().data();

        assertThat(list).hasSize(1);
        assertThat(list.get(0).vertical()).isEqualTo(Vertical.HOTEL);
        assertThat(list.get(0).rate()).isEqualByComparingTo("0.10");
        assertThat(list.get(0).organizationSpecific()).isFalse();
        assertThat(list.get(0).validFrom()).isEqualTo(since);
    }

    @Test
    void organizationOverride_winsAndIsMarked() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        when(repo.findFirstByVerticalAndSupplierOrganizationIdAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(eq(Vertical.BUS), eq(org), any()))
                .thenReturn(Optional.of(rate("0.0800", org, since)));

        var list = controller.rates(user, org, List.of(Vertical.BUS)).getBody().data();

        assertThat(list).singleElement().satisfies(r -> {
            assertThat(r.rate()).isEqualByComparingTo("0.08");
            assertThat(r.organizationSpecific()).isTrue();
        });
    }

    @Test
    void noRate_andFlight_giveAnEmptyList() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        when(repo.findFirstByVerticalAndSupplierOrganizationIdAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(eq(Vertical.CAR), eq(org), any()))
                .thenReturn(Optional.empty());
        when(repo.findFirstByVerticalAndSupplierOrganizationIdIsNullAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(eq(Vertical.CAR), any()))
                .thenReturn(Optional.empty());

        assertThat(controller.rates(user, org, List.of(Vertical.CAR, Vertical.FLIGHT)).getBody().data()).isEmpty();
    }
}
