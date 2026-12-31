package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** DECISIONS-3112 6.4: the switch off lets a failed check through, on refuses (422 without acceptance, 503 without answer). */
class LegalAcceptanceGuardTest {

    OrderClient client = mock(OrderClient.class);
    UUID user = UUID.randomUUID(), order = UUID.randomUUID();

    void answer(boolean accepted, boolean required) {
        when(client.legalAcceptance(any(), any())).thenReturn(
                new OrderClient.Envelope<>(true, new OrderClient.LegalAcceptanceDto(accepted, required), null));
    }

    @Test
    void offLetsAFailedCheckAndMissingAcceptanceThrough() {
        when(client.legalAcceptance(any(), any())).thenThrow(new RuntimeException("down"));
        assertThatCode(() -> new LegalAcceptanceGuard(client, false).check(user, order)).doesNotThrowAnyException();
        OrderClient c2 = mock(OrderClient.class);
        when(c2.legalAcceptance(any(), any())).thenReturn(new OrderClient.Envelope<>(true, new OrderClient.LegalAcceptanceDto(false, false), null));
        assertThatCode(() -> new LegalAcceptanceGuard(c2, false).check(user, order)).doesNotThrowAnyException();
    }

    @Test
    void onRefusesWithoutAcceptanceAndWithoutAnswer() {
        answer(false, false);
        assertThatThrownBy(() -> new LegalAcceptanceGuard(client, true).check(user, order)).isInstanceOf(BusinessRuleException.class);
        OrderClient down = mock(OrderClient.class);
        when(down.legalAcceptance(any(), any())).thenThrow(new RuntimeException("down"));
        assertThatThrownBy(() -> new LegalAcceptanceGuard(down, true).check(user, order))
                .isInstanceOf(LegalAcceptanceGuard.UnavailableException.class)
                .hasMessage("Onayınız şu anda doğrulanamadı, ödeme alınmadı. Lütfen tekrar deneyin.");
    }

    @Test
    void onPassesWithAcceptance() {
        answer(true, true);
        assertThatCode(() -> new LegalAcceptanceGuard(client, true).check(user, order)).doesNotThrowAnyException();
    }
}
