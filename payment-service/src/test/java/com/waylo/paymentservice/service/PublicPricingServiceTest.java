package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.CommissionRate;
import com.waylo.paymentservice.domain.PayoutDaySetting;
import com.waylo.paymentservice.domain.Vertical;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.repository.CommissionRateRepository;
import com.waylo.paymentservice.repository.PayoutDaySettingRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** 10.2: the public numbers are the general rates only, the payout day is empty until an admin sets 1 to 60. */
class PublicPricingServiceTest {

    private final CommissionRateRepository rates = mock(CommissionRateRepository.class);
    private final PayoutDaySettingRepository settings = mock(PayoutDaySettingRepository.class);
    private final PublicPricingService service = new PublicPricingService(new CommissionService(rates), settings);

    private static CommissionRate rate(String r) {
        CommissionRate c = new CommissionRate();
        c.setRate(new BigDecimal(r));
        return c;
    }

    @Test
    void onlyGeneralRatesAreListedAndNeverAnOrganizationRate() {
        when(rates.findFirstByVerticalAndSupplierOrganizationIdIsNullAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(
                eq(Vertical.HOTEL), any())).thenReturn(Optional.of(rate("0.1200")));
        when(rates.findFirstByVerticalAndSupplierOrganizationIdIsNullAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(
                eq(Vertical.BUS), any())).thenReturn(Optional.of(rate("0.0800")));
        when(settings.findById(PayoutDaySetting.ROW_ID)).thenReturn(Optional.empty());

        var out = service.current();

        assertThat(out.rates()).extracting(PublicPricingService.PublicRate::vertical).containsExactly("HOTEL", "BUS");
        assertThat(out.payoutBusinessDays()).isNull();
        verify(rates, never()).findFirstByVerticalAndSupplierOrganizationIdAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(
                any(), any(), any());
    }

    @Test
    void noRateMeansEmptyListAndFlightIsNeverListed() {
        when(rates.findFirstByVerticalAndSupplierOrganizationIdIsNullAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(
                any(), any())).thenReturn(Optional.empty());
        when(settings.findById(PayoutDaySetting.ROW_ID)).thenReturn(Optional.empty());
        assertThat(service.current().rates()).isEmpty();
    }

    @Test
    void payoutDaysAreValidFromOneToSixty() {
        UUID admin = UUID.randomUUID();
        when(settings.findById(PayoutDaySetting.ROW_ID)).thenReturn(Optional.empty());
        assertThat(service.setPayoutBusinessDays(1, admin)).isEqualTo(1);
        assertThat(service.setPayoutBusinessDays(60, admin)).isEqualTo(60);
        assertThatThrownBy(() -> service.setPayoutBusinessDays(0, admin)).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.setPayoutBusinessDays(61, admin)).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.setPayoutBusinessDays(-3, admin)).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void emptyValueClearsTheSetting() {
        var row = new PayoutDaySetting(5, null);
        when(settings.findById(PayoutDaySetting.ROW_ID)).thenReturn(Optional.of(row));
        assertThat(service.setPayoutBusinessDays(null, UUID.randomUUID())).isNull();
        verify(settings).delete(row);
    }
}
