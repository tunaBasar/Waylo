package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.GroupOfferLine;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * w1-operasyon-4: a purchasing department rejects an offer over one kuruş. Each line's base + VAT + accommodation tax is the
 * line amount, the lines' bases add up to the base per rate and to the whole base, and base + VAT + tax is the total.
 */
class GroupOfferSumsTest {

    private static final BigDecimal[] VAT = {BigDecimal.ZERO, BigDecimal.ONE, BigDecimal.TEN, new BigDecimal("20")};
    private static final BigDecimal[] ACC = {BigDecimal.ZERO, BigDecimal.ONE, new BigDecimal("2")};

    @Test
    void the_44_person_offer_of_tonight() {
        GroupOfferLine hotel = new GroupOfferLine(1, "Otel 22 oda", 22, new BigDecimal("5000.00"), BigDecimal.TEN).withAccommodationTax(new BigDecimal("2"));
        GroupOfferLine bus = new GroupOfferLine(2, "Otobüs", 1, new BigDecimal("70000.00"), new BigDecimal("20"));
        var s = GroupOfferSums.of(List.of(hotel, bus), 44);
        var h = GroupOfferSums.line(hotel);
        var b = GroupOfferSums.line(bus);
        assertThat(h.vat()).isEqualByComparingTo("9821.43");
        assertThat(h.accommodationTax()).isEqualByComparingTo("1964.29");
        assertThat(h.base()).isEqualByComparingTo("98214.28");
        assertThat(b.base()).isEqualByComparingTo("58333.33");
        assertThat(h.base().add(b.base())).isEqualByComparingTo(s.base()).isEqualByComparingTo("156547.61");
        assertThat(s.total()).isEqualByComparingTo("180000.00");
    }

    @Test
    void random_offers_add_up_to_the_kurus() {
        Random rnd = new Random(20270101L);
        for (int run = 0; run < 2000; run++) {
            List<GroupOfferLine> lines = new ArrayList<>();
            int n = 1 + rnd.nextInt(8);
            for (int k = 0; k < n; k++) {
                BigDecimal unit = BigDecimal.valueOf(1 + rnd.nextInt(2_000_000), 2);
                GroupOfferLine l = new GroupOfferLine(k + 1, "Satır " + k, 1 + rnd.nextInt(60), unit, VAT[rnd.nextInt(VAT.length)]);
                lines.add(rnd.nextBoolean() ? l.withAccommodationTax(ACC[rnd.nextInt(ACC.length)]) : l);
            }
            var s = GroupOfferSums.of(lines, 1 + rnd.nextInt(50));
            BigDecimal base = BigDecimal.ZERO, vat = BigDecimal.ZERO, acc = BigDecimal.ZERO;
            java.util.Map<BigDecimal, BigDecimal> baseByRate = new java.util.TreeMap<>();
            for (GroupOfferLine l : lines) {
                var ls = GroupOfferSums.line(l);
                assertThat(ls.base().add(ls.vat()).add(ls.accommodationTax())).isEqualByComparingTo(l.amount());
                assertThat(ls.base().scale()).isLessThanOrEqualTo(2);
                base = base.add(ls.base()); vat = vat.add(ls.vat()); acc = acc.add(ls.accommodationTax());
                baseByRate.merge(l.getVatRate().stripTrailingZeros(), ls.base(), BigDecimal::add);
            }
            assertThat(s.base()).isEqualByComparingTo(base);
            assertThat(s.vatTotal()).isEqualByComparingTo(vat);
            assertThat(s.accommodationTax()).isEqualByComparingTo(acc);
            assertThat(s.base().add(s.vatTotal()).add(s.accommodationTax())).isEqualByComparingTo(s.total());
            assertThat(s.vat().stream().map(GroupOfferSums.VatSum::base).reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo(s.base());
            assertThat(s.vat().stream().map(GroupOfferSums.VatSum::amount).reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo(s.vatTotal());
            for (var v : s.vat()) assertThat(v.base()).isEqualByComparingTo(baseByRate.get(v.rate().stripTrailingZeros()));
        }
    }
}
