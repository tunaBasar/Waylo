package com.waylo.carrentalservice.controller;

import com.waylo.carrentalservice.dto.CarDtos.PublicBranchResponse;
import com.waylo.carrentalservice.service.HoldService;
import com.waylo.carrentalservice.service.OfferService;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class CarPublicControllerBranchesTest {

    private final OfferService offers = mock(OfferService.class);
    private final CarPublicController controller = new CarPublicController(offers, mock(HoldService.class));
    private final PublicBranchResponse branch = new PublicBranchResponse(UUID.randomUUID(), UUID.randomUUID(),
            "Esenboğa", "Ankara", "adres", null, null);

    @Test
    void passesCityAndQuery() {
        when(offers.sellableBranches("Ankara", "ese")).thenReturn(List.of(branch));
        assertThat(controller.branches("Ankara", "ese").data()).containsExactly(branch);
    }

    @Test
    void branchByIdReturnsEnvelope() {
        when(offers.sellableBranch(branch.id())).thenReturn(branch);
        assertThat(controller.branch(branch.id()).data()).isEqualTo(branch);
    }

    @Test
    void noParametersStillWorks() {
        when(offers.sellableBranches(null, null)).thenReturn(List.of(branch));
        assertThat(controller.branches(null, null).data()).containsExactly(branch);
    }
}
