package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.Campaign;
import com.waylo.pricingservice.domain.DiscountType;
import com.waylo.pricingservice.domain.FundedBy;
import com.waylo.pricingservice.domain.PromoCode;
import com.waylo.pricingservice.exception.BusinessRuleException;
import com.waylo.pricingservice.repository.CampaignRepository;
import com.waylo.pricingservice.repository.PromoCodeRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.*;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** BUS-COMPLIANCE-CONTRACT.md section 5.2 coupon rules: personal, BUS only, one per purchase, 6 months, platform funded. */
class OpenTicketServiceTest {

    private final PromoCodeRepository codes = mock(PromoCodeRepository.class);
    private final CampaignRepository campaigns = mock(CampaignRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-02-01T09:00:00Z"), ZoneOffset.UTC);
    private final OpenTicketService service = new OpenTicketService(codes, campaigns, clock);

    @Test
    void issuesAPersonalSingleUseBusCouponValidSixMonths() {
        UUID order = UUID.randomUUID();
        when(codes.findBySourceOrderId(order)).thenReturn(Optional.empty());
        when(codes.saveAndFlush(any(PromoCode.class))).thenAnswer(i -> i.getArgument(0));

        var t = service.issue(order, "cust-1", new BigDecimal("850.5"), "TRY");

        ArgumentCaptor<Campaign> c = ArgumentCaptor.forClass(Campaign.class);
        verify(campaigns).save(c.capture());
        assertThat(c.getValue().getVertical()).isEqualTo("OTOBÜS");
        assertThat(c.getValue().getScopeOrgId()).isNull();
        assertThat(c.getValue().getDiscountType()).isEqualTo(DiscountType.FIXED);
        assertThat(c.getValue().getFundedBy()).isEqualTo(FundedBy.PLATFORM);
        assertThat(c.getValue().getMaxUsesGlobal()).isEqualTo(1);
        assertThat(t.amount()).isEqualByComparingTo("850.50");
        assertThat(t.code()).startsWith("ACIK-");
        assertThat(t.sourceOrderId()).isEqualTo(order);
        // 12:00 Istanbul on 01.02.2027 -> valid until 01.08.2027 12:00
        assertThat(t.validUntil()).isEqualTo(LocalDateTime.of(2027, 8, 1, 12, 0));
        ArgumentCaptor<PromoCode> p = ArgumentCaptor.forClass(PromoCode.class);
        verify(codes).saveAndFlush(p.capture());
        assertThat(p.getValue().getCustomerId()).isEqualTo("cust-1");
        assertThat(p.getValue().getMaxUsesTotal()).isEqualTo(1);
    }

    @Test
    void secondCallForTheSamePurchaseReturnsTheFirstCoupon() {
        UUID order = UUID.randomUUID();
        Campaign c = new Campaign();
        c.setDiscountValue(new BigDecimal("500"));
        PromoCode existing = new PromoCode();
        existing.setCampaign(c);
        existing.setCode("ACIK-AAAAAAAAAA");
        existing.setUsesCount(0);
        existing.setSourceOrderId(order);
        when(codes.findBySourceOrderId(order)).thenReturn(Optional.of(existing));

        assertThat(service.issue(order, "cust-1", new BigDecimal("500"), "TRY").code()).isEqualTo("ACIK-AAAAAAAAAA");
        verifyNoInteractions(campaigns);
    }

    @Test
    void rejectsZeroAmountAndMissingCustomer() {
        assertThatThrownBy(() -> service.issue(UUID.randomUUID(), "c", BigDecimal.ZERO, "TRY")).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.issue(UUID.randomUUID(), " ", BigDecimal.TEN, "TRY")).isInstanceOf(BusinessRuleException.class);
    }
}
