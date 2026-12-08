package com.waylo.busservice.service;

import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** BUS-COMPLIANCE-CONTRACT.md section 6.2: the PNR printed on the e-ticket. */
class ETicketServiceTest {

    @Test
    void pnrIsTheFirstEightHexDigitsUpperCase() {
        assertThat(ETicketService.pnr(UUID.fromString("3fa85f64-5717-4562-b3fc-2c963f66afa6"))).isEqualTo("3FA85F64");
    }
}
