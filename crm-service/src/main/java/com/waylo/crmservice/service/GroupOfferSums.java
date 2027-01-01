package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.GroupOfferLine;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * COMPANY-CUSTOMERS-CONTRACT 1.1: the sums of an offer with the rule of the orders (package-booking WithholdingBase,
 * TAX-ADMIN 1.4). Per line: B = amount / (1 + VAT + accommodation tax), each tax = B x rate HALF_UP to kuruş,
 * base = amount - taxes. Base, VAT per rate and accommodation tax add up to the total to the kuruş.
 */
public final class GroupOfferSums {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private GroupOfferSums() {}

    public record VatSum(BigDecimal rate, BigDecimal base, BigDecimal amount) {}

    /** w1-operasyon-4: one line's base, VAT and accommodation tax; they add up to the line amount, the lines to the sums. */
    public record LineSum(BigDecimal base, BigDecimal vat, BigDecimal accommodationTax) {}

    /** Per line: B = amount / (1 + VAT + accommodation tax), each tax = B x rate HALF_UP to kuruş, base = amount - taxes. */
    public static LineSum line(GroupOfferLine l) {
        BigDecimal amount = l.amount().setScale(2, RoundingMode.HALF_UP);
        BigDecimal vr = l.getVatRate().divide(HUNDRED, 6, RoundingMode.HALF_UP);
        BigDecimal ar = l.getAccommodationTaxRate().divide(HUNDRED, 6, RoundingMode.HALF_UP);
        BigDecimal b = amount.divide(BigDecimal.ONE.add(vr).add(ar), 10, RoundingMode.HALF_UP);
        BigDecimal vat = b.multiply(vr).setScale(2, RoundingMode.HALF_UP);
        BigDecimal tax = b.multiply(ar).setScale(2, RoundingMode.HALF_UP);
        return new LineSum(amount.subtract(vat).subtract(tax), vat, tax);
    }

    /** perPerson is null when the people count is 0. */
    public record Sums(BigDecimal base, List<VatSum> vat, BigDecimal vatTotal, BigDecimal accommodationTax, BigDecimal total,
                       int people, BigDecimal perPerson) {}

    public static Sums of(List<GroupOfferLine> lines, int people) {
        Map<BigDecimal, BigDecimal[]> byRate = new TreeMap<>();
        BigDecimal base = BigDecimal.ZERO, vatTotal = BigDecimal.ZERO, acc = BigDecimal.ZERO, total = BigDecimal.ZERO;
        for (GroupOfferLine l : lines) {
            BigDecimal amount = l.amount().setScale(2, RoundingMode.HALF_UP);
            LineSum ls = line(l);
            BigDecimal vat = ls.vat();
            BigDecimal tax = ls.accommodationTax();
            BigDecimal lineBase = ls.base();
            BigDecimal[] slot = byRate.computeIfAbsent(l.getVatRate().stripTrailingZeros(), k -> new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO});
            slot[0] = slot[0].add(lineBase);
            slot[1] = slot[1].add(vat);
            base = base.add(lineBase);
            vatTotal = vatTotal.add(vat);
            acc = acc.add(tax);
            total = total.add(amount);
        }
        List<VatSum> vat = byRate.entrySet().stream()
                .map(e -> new VatSum(e.getKey().setScale(2, RoundingMode.HALF_UP), e.getValue()[0].setScale(2), e.getValue()[1].setScale(2)))
                .toList();
        BigDecimal per = people > 0 ? total.divide(BigDecimal.valueOf(people), 2, RoundingMode.HALF_UP) : null;
        return new Sums(base.setScale(2), vat, vatTotal.setScale(2), acc.setScale(2), total.setScale(2), people, per);
    }
}
