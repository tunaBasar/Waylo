package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.service.CancellationPolicyResolver;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class CancellationPolicyControllerTest {

    private Map<String, CancellationPolicyController.VerticalPolicy> read(CancellationPolicyResolver r) {
        var res = new CancellationPolicyController(r).policies();
        assertThat(res.getStatusCode().is2xxSuccessful()).isTrue();
        assertThat(res.getHeaders().getCacheControl()).contains("max-age=300");
        return res.getBody().data();
    }

    @Test
    void valuesFollowTheConfiguration() {
        var data = read(new CancellationPolicyResolver("FREE_UNTIL", "24", "FREE_UNTIL", "12", "FREE_UNTIL", "24"));
        assertThat(data.get("FLIGHT").freeHoursBefore()).isEqualTo(24);
        assertThat(data.get("CAR").freeHoursBefore()).isEqualTo(24);
        assertThat(data.get("BUS").freeHoursBefore()).isEqualTo(12);
        assertThat(data.get("BUS").policy()).isEqualTo("FREE_UNTIL");
    }

    @Test
    void overrideIsReflected() {
        var data = read(new CancellationPolicyResolver("NON_REFUNDABLE", "", "FREE_UNTIL", "6", "", ""));
        assertThat(data.get("CAR").policy()).isEqualTo("NON_REFUNDABLE");
        assertThat(data.get("CAR").freeHoursBefore()).isNull();
        assertThat(data.get("BUS").freeHoursBefore()).isEqualTo(6);
        assertThat(data.get("FLIGHT").policy()).isEqualTo("FREE_CANCELLATION");
    }
}
