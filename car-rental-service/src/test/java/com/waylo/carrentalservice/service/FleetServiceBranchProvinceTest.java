package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.Branch;
import com.waylo.carrentalservice.dto.CarDtos.BranchRequest;
import com.waylo.carrentalservice.dto.CarDtos.BranchResponse;
import com.waylo.carrentalservice.repository.*;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.LocalTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class FleetServiceBranchProvinceTest {

    @Test
    void createBranchStoresProvinceInTurkishSpelling() {
        BranchRepository branches = mock(BranchRepository.class);
        FleetService service = new FleetService(mock(AuthGateway.class), mock(CarSettings.class), Clock.systemUTC(),
                branches, mock(VehicleRepository.class), mock(CategoryRateRepository.class),
                mock(OneWayRouteRepository.class), mock(CarDocumentRepository.class), mock(RentalRepository.class),
                mock(DriverLicenceRepository.class), mock(com.waylo.carrentalservice.client.CrmClient.class),
                mock(RentalReturnRepository.class));
        when(branches.save(any(Branch.class))).thenAnswer(inv -> inv.getArgument(0));

        BranchResponse created = service.createBranch(UUID.randomUUID(), UUID.randomUUID(), new BranchRequest(
                "Havalimanı", "Istanbul", "Terminal 1", null, LocalTime.of(8, 0), LocalTime.of(20, 0), true));

        assertThat(created.city()).isEqualTo("İstanbul");
    }
}
