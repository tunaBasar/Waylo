package com.waylo.paymentservice.service;

import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.PayoutProfileRepository;
import com.waylo.paymentservice.repository.WithholdingTaxRateRepository;

import static org.mockito.Mockito.mock;

/** Test helper: a WithholdingTaxService without a rate row, so nothing is withheld (tests that are not about stopaj). */
final class NoWithholding {

    private NoWithholding() {}

    static WithholdingTaxService service() {
        return new WithholdingTaxService(mock(WithholdingTaxRateRepository.class), mock(PayoutProfileRepository.class),
                mock(EscrowItemRepository.class), null, "", "");
    }
}
