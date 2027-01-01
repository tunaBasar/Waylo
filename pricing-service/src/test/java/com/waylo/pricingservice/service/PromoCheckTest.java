package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.Campaign;
import com.waylo.pricingservice.domain.PromoCode;
import com.waylo.pricingservice.repository.CampaignRepository;
import com.waylo.pricingservice.repository.PromoCodeRepository;
import com.waylo.pricingservice.repository.PromoReservationRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** i1: a code is checked when entered, with the order's rules and codes, nothing reserved. */
class PromoCheckTest {

    PromoCodeRepository codes = mock(PromoCodeRepository.class);
    PromoReservationRepository reservations = mock(PromoReservationRepository.class);
    QuoteService service = new QuoteService(mock(QuoteLogic.class), mock(CampaignRepository.class), codes, reservations,
            mock(TaxService.class));

    PromoCode code(String vertical, BigDecimal min) {
        Campaign c = new Campaign();
        c.setVertical(vertical);
        c.setStartAt(LocalDateTime.now().minusDays(1));
        c.setEndAt(LocalDateTime.now().plusDays(1));
        c.setMinOrderAmount(min);
        PromoCode p = new PromoCode();
        p.setCode("YAZ10");
        p.setCampaign(c);
        p.setValidFrom(LocalDateTime.now().minusDays(1));
        p.setValidUntil(LocalDateTime.now().plusDays(1));
        return p;
    }

    @Test
    void validCode_answersItsVertical_reservesNothing() {
        when(codes.findByCode("YAZ10")).thenReturn(Optional.of(code("HOTEL", BigDecimal.ZERO)));
        QuoteService.CodeCheck r = service.checkCode(" yaz10 ", List.of("HOTEL", "CAR"), new BigDecimal("1000"), "u1");
        assertThat(r.vertical()).isEqualTo("HOTEL");
        assertThat(r.scopedToCompany()).isFalse();
        verify(reservations, never()).save(any());
    }

    @Test
    void unknown_otherVertical_belowMinimum_areRefusedWithTheOrderCodes() {
        when(codes.findByCode("NOPE")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.checkCode("NOPE", List.of("HOTEL"), BigDecimal.TEN, "u1"))
                .hasFieldOrPropertyWithValue("ruleCode", "PROMO_CODE_INVALID");
        when(codes.findByCode("YAZ10")).thenReturn(Optional.of(code("BUS", new BigDecimal("500"))));
        assertThatThrownBy(() -> service.checkCode("YAZ10", List.of("HOTEL"), BigDecimal.TEN, "u1"))
                .hasFieldOrPropertyWithValue("ruleCode", "PROMO_CODE_INVALID");
        assertThatThrownBy(() -> service.checkCode("YAZ10", List.of("BUS"), BigDecimal.TEN, "u1"))
                .hasFieldOrPropertyWithValue("ruleCode", "MIN_ORDER_NOT_MET");
    }
}
