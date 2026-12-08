package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.TaxRate;
import com.waylo.pricingservice.dto.TaxRateRequest;
import com.waylo.pricingservice.dto.TaxRateUpdateRequest;
import com.waylo.pricingservice.exception.TaxRateConflictException;
import com.waylo.pricingservice.repository.CampaignRepository;
import com.waylo.pricingservice.repository.PromoCodeRepository;
import com.waylo.pricingservice.repository.TaxRateRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** TAX-ADMIN-CONTRACT.md 1.2: rows in effect are immutable, future rows are editable, backdating and duplicates are 409. */
class AdminServiceTaxRulesTest {

    // 2026-12-08 12:00 Istanbul = 09:00 UTC
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-08T09:00:00Z"), ZoneOffset.UTC);

    private TaxRateRepository repo;
    private AdminService service;

    @BeforeEach
    void setUp() {
        repo = mock(TaxRateRepository.class);
        service = new AdminService(mock(CampaignRepository.class), mock(PromoCodeRepository.class), repo, CLOCK);
        when(repo.save(any(TaxRate.class))).thenAnswer(i -> i.getArgument(0));
    }

    private static TaxRate row(String from) {
        TaxRate r = new TaxRate();
        r.setId(UUID.randomUUID());
        r.setVertical("HOTEL");
        r.setTaxType("KONAKLAMA_VERGISI");
        r.setRate(new BigDecimal("0.01"));
        r.setInclusive(true);
        r.setValidFrom(LocalDateTime.parse(from));
        return r;
    }

    private static TaxRateRequest request(String from, boolean inclusive) {
        return new TaxRateRequest("HOTEL", null, "KONAKLAMA_VERGISI", new BigDecimal("0.02"), inclusive, LocalDateTime.parse(from), "not");
    }

    @Test
    void rowInEffect_cannotBeChangedOrDeleted() {
        TaxRate started = row("2026-05-01T00:00:00");
        when(repo.findById(started.getId())).thenReturn(Optional.of(started));
        assertThatThrownBy(() -> service.updateTaxRate(started.getId(), new TaxRateUpdateRequest(new BigDecimal("0.03"), null, null)))
                .isInstanceOfSatisfying(TaxRateConflictException.class, e -> assertThat(e.getCode()).isEqualTo("TAX_RATE_IN_EFFECT"));
        assertThatThrownBy(() -> service.deleteTaxRate(started.getId()))
                .isInstanceOfSatisfying(TaxRateConflictException.class, e -> assertThat(e.getCode()).isEqualTo("TAX_RATE_IN_EFFECT"));
        verify(repo, never()).deleteById(any());
    }

    @Test
    void futureRow_canBeChangedAndDeleted() {
        TaxRate future = row("2027-01-01T00:00:00");
        when(repo.findById(future.getId())).thenReturn(Optional.of(future));
        var res = service.updateTaxRate(future.getId(), new TaxRateUpdateRequest(new BigDecimal("0.03"), null, "yeni not"));
        assertThat(res.rate()).isEqualByComparingTo("0.03");
        assertThat(res.note()).isEqualTo("yeni not");
        assertThat(res.inEffect()).isFalse();
        service.deleteTaxRate(future.getId());
        verify(repo).deleteById(future.getId());
    }

    @Test
    void duplicateStart_isRejected() {
        when(repo.findByVerticalAndTaxType("HOTEL", "KONAKLAMA_VERGISI")).thenReturn(List.of(row("2027-01-01T00:00:00")));
        assertThatThrownBy(() -> service.createTaxRate(request("2027-01-01T00:00:00", true)))
                .isInstanceOfSatisfying(TaxRateConflictException.class, e -> assertThat(e.getCode()).isEqualTo("TAX_RATE_DUPLICATE"));
    }

    @Test
    void backdated_rejectedOnceARowExists_butAllowedForTheFirstRow() {
        when(repo.findByVerticalAndTaxType("HOTEL", "KONAKLAMA_VERGISI")).thenReturn(List.of(row("2026-05-01T00:00:00")));
        assertThatThrownBy(() -> service.createTaxRate(request("2026-12-01T00:00:00", true)))
                .isInstanceOfSatisfying(TaxRateConflictException.class, e -> assertThat(e.getCode()).isEqualTo("TAX_RATE_BACKDATED"));

        when(repo.findByVerticalAndTaxType("HOTEL", "KONAKLAMA_VERGISI")).thenReturn(List.of());
        assertThat(service.createTaxRate(request("2026-05-01T00:00:00", true)).validFrom()).isEqualTo(LocalDateTime.parse("2026-05-01T00:00:00"));
    }

    @Test
    void todayOrLater_isAcceptedAfterTheFirstRow() {
        when(repo.findByVerticalAndTaxType("HOTEL", "KONAKLAMA_VERGISI")).thenReturn(List.of(row("2026-05-01T00:00:00")));
        assertThat(service.createTaxRate(request("2027-01-01T00:00:00", true)).taxType()).isEqualTo("KONAKLAMA_VERGISI");
    }

    @Test
    void inclusiveFalse_isRejected() {
        assertThatThrownBy(() -> service.createTaxRate(request("2027-01-01T00:00:00", false)))
                .hasMessageContaining("inclusive");
    }
}
