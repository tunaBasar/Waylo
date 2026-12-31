package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.PayoutProfile;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.PayoutProfileRepository;
import com.waylo.paymentservice.repository.WithholdingTaxRateRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Rounding, who is withheld, the monthly report and its CSV (IYZICO-CONTRACT.md 9.1). */
class WithholdingTaxServiceTest {

    static final String KEY = Base64.getEncoder().encodeToString(new byte[32]);

    WithholdingTaxRateRepository rates = mock(WithholdingTaxRateRepository.class);
    PayoutProfileRepository profiles = mock(PayoutProfileRepository.class);
    EscrowItemRepository escrows = mock(EscrowItemRepository.class);
    IbanCrypto crypto = new IbanCrypto(KEY);
    UUID platform = UUID.randomUUID();
    UUID flightSeller = UUID.randomUUID();
    WithholdingTaxService service = new WithholdingTaxService(rates, profiles, escrows, crypto, platform.toString(),
            "5a1e7a2c-0000-4000-8000-000000000001," + flightSeller);

    @Test
    void roundsHalfUpPerItem() {
        BigDecimal one = new BigDecimal("0.0100");
        assertThat(WithholdingTaxService.amount(new BigDecimal("1250.50"), one)).isEqualByComparingTo("12.51"); // 12.505
        assertThat(WithholdingTaxService.amount(new BigDecimal("833.33"), one)).isEqualByComparingTo("8.33");
        assertThat(WithholdingTaxService.amount(new BigDecimal("0.49"), one)).isEqualByComparingTo("0.00");
        assertThat(WithholdingTaxService.amount(new BigDecimal("0.50"), one)).isEqualByComparingTo("0.01");
        assertThat(WithholdingTaxService.amount(null, one)).isEqualByComparingTo("0");
    }

    @Test
    void platformArchiveFlightSellerAndExemptAreNotWithheld() {
        when(profiles.findByOrganizationId(any())).thenReturn(Optional.empty());
        assertThat(service.withheld(platform)).isFalse();
        assertThat(service.withheld(UUID.fromString("5a1e7a2c-0000-4000-8000-000000000001"))).isFalse();
        assertThat(service.withheld(flightSeller)).isFalse();
        UUID partner = UUID.randomUUID();
        assertThat(service.withheld(partner)).isTrue();
        PayoutProfile exempt = new PayoutProfile();
        exempt.setWithholdingStatus(PayoutProfile.Withholding.EXEMPT);
        when(profiles.findByOrganizationId(partner)).thenReturn(Optional.of(exempt));
        assertThat(service.withheld(partner)).isFalse();
    }

    @Test
    void usesTheRateInForceOnTheIstanbulCaptureDay() {
        when(profiles.findByOrganizationId(any())).thenReturn(Optional.empty());
        when(rates.findFirstByValidFromLessThanEqualOrderByValidFromDesc(LocalDate.of(2026, 1, 1))).thenReturn(Optional.of(
                new com.waylo.paymentservice.domain.WithholdingTaxRate(UUID.randomUUID(), LocalDate.of(2025, 1, 1),
                        new BigDecimal("0.0100"), "x")));
        // 31.12.2025 21:30Z is already 01.01.2026 in Istanbul
        WithholdingTaxService.Withholding w = service.decide(UUID.randomUUID(), new BigDecimal("1000.00"),
                Instant.parse("2025-12-31T21:30:00Z"));
        assertThat(w.amount()).isEqualByComparingTo("10.00");
        assertThat(service.decide(UUID.randomUUID(), null, Instant.now()).amount()).isEqualByComparingTo("0");
    }

    EscrowItem released(UUID org, String base, String withheld) {
        EscrowItem e = new EscrowItem();
        e.setSupplierOrganizationId(org);
        e.setWithholdingBase(new BigDecimal(base));
        e.setWithholdingTaxAmount(new BigDecimal(withheld));
        e.setReleasedAt(Instant.parse("2026-11-10T10:00:00Z"));
        return e;
    }

    @Test
    void reportGroupsByPartnerWithFullTaxIdAndDueDate() {
        UUID company = UUID.randomUUID();
        UUID person = UUID.randomUUID();
        PayoutProfile c = new PayoutProfile();
        c.setLegalTitle("Ege; Otelcilik A.Ş.");
        c.setTaxNumberCiphertext(crypto.encrypt("1234567890"));
        PayoutProfile p = new PayoutProfile();
        p.setLegalTitle("Ayşe Yılmaz");
        p.setIdentityCiphertext(crypto.encrypt("10000000146"));
        when(profiles.findByOrganizationId(company)).thenReturn(Optional.of(c));
        when(profiles.findByOrganizationId(person)).thenReturn(Optional.of(p));
        when(escrows.findWithheldReleasedBetween(Instant.parse("2026-10-31T21:00:00Z"), Instant.parse("2026-11-30T21:00:00Z")))
                .thenReturn(List.of(released(company, "1000.00", "10.00"), released(company, "250.50", "2.51"),
                        released(person, "500.00", "5.00")));

        WithholdingTaxService.Report r = service.report(YearMonth.of(2026, 11));
        assertThat(r.dueDate()).isEqualTo(LocalDate.of(2026, 12, 26));
        assertThat(r.totalBase()).isEqualByComparingTo("1750.50");
        assertThat(r.totalWithheld()).isEqualByComparingTo("17.51");
        WithholdingTaxService.Row ayse = r.rows().get(0);
        assertThat(ayse.taxIdType()).isEqualTo("TCKN");
        assertThat(ayse.taxId()).isEqualTo("10000000146");
        WithholdingTaxService.Row ege = r.rows().get(1);
        assertThat(ege.taxIdType()).isEqualTo("VKN");
        assertThat(ege.taxId()).isEqualTo("1234567890");
        assertThat(ege.itemCount()).isEqualTo(2);
        assertThat(ege.withheld()).isEqualByComparingTo("12.51");

        String csv = new String(WithholdingTaxService.csv(r), StandardCharsets.UTF_8);
        assertThat(csv).startsWith("\uFEFFUnvan;VKN/TCKN;Matrah;Stopaj;Kalem sayısı\r\n");
        assertThat(csv).contains("Ayşe Yılmaz;10000000146;500,00;5,00;1\r\n");
        assertThat(csv).contains("\"Ege; Otelcilik A.Ş.\";1234567890;1250,50;12,51;2\r\n");
        assertThat(WithholdingTaxService.csv(r)[0]).isEqualTo((byte) 0xEF); // UTF-8 BOM
    }

    @Test
    void csvCellOfAPartnerTitleNeverRunsAsAFormula() {
        // a partner can name its company "=HYPERLINK(...)": the admin opens the stopaj CSV in Excel (abuse check 01.01.2027)
        assertThat(WithholdingTaxService.cell("=HYPERLINK(\"http://x\")")).isEqualTo("\"'=HYPERLINK(\"\"http://x\"\")\"");
        assertThat(WithholdingTaxService.cell("+90 Turizm")).isEqualTo("'+90 Turizm");
        assertThat(WithholdingTaxService.cell("-1+1")).isEqualTo("'-1+1");
        assertThat(WithholdingTaxService.cell("@SUM(A1)")).isEqualTo("'@SUM(A1)");
        assertThat(WithholdingTaxService.cell("\tcmd")).isEqualTo("'\tcmd");
        assertThat(WithholdingTaxService.cell("Ege Otelcilik")).isEqualTo("Ege Otelcilik");
        assertThat(WithholdingTaxService.cell("1234567890")).isEqualTo("1234567890");
    }

    @Test
    void splitRowsShareTheWithheldTaxExactly() {
        EscrowItem e = new EscrowItem();
        e.setChargedAmount(new BigDecimal("1000.00"));
        e.setWithholdingTaxAmount(new BigDecimal("10.01"));
        com.waylo.paymentservice.domain.ShareItemAllocation a = new com.waylo.paymentservice.domain.ShareItemAllocation();
        a.setAmount(new BigDecimal("333.33"));
        com.waylo.paymentservice.domain.ShareItemAllocation b = new com.waylo.paymentservice.domain.ShareItemAllocation();
        b.setAmount(new BigDecimal("666.67"));
        List<BigDecimal> parts = EscrowService.withheldParts(e, List.of(a, b));
        assertThat(parts.get(0)).isEqualByComparingTo("3.33");
        assertThat(parts.get(1)).isEqualByComparingTo("6.68");
    }

    @Test
    void badMonthIs400() {
        assertThatThrownBy(() -> WithholdingTaxService.month("2026-13")).hasMessageContaining("YYYY-MM");
        assertThat(WithholdingTaxService.month("2026-02")).isEqualTo(YearMonth.of(2026, 2));
    }
}
