package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.Branch;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.exception.ResourceNotFoundException;
import com.waylo.carrentalservice.repository.*;
import org.junit.jupiter.api.Test;

import java.time.*;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

/** i6-2: one place with desks of several companies, pickupBranchId and returnBranchId repeatable. */
class OfferServicePlaceTest {
    private final BranchRepository branches = mock(BranchRepository.class);
    private final OfferService service = new OfferService(mock(AuthGateway.class), new CarSettings(false, 15),
            Clock.fixed(Instant.parse("2027-02-01T00:00:00Z"), ZoneOffset.UTC), branches, mock(VehicleRepository.class),
            mock(CategoryRateRepository.class), mock(OneWayRouteRepository.class), mock(CarDocumentRepository.class), mock(RentalRepository.class));

    private Branch b(UUID org) {
        Branch x = new Branch();
        x.id = UUID.randomUUID();
        x.organizationId = org;
        when(branches.findById(x.id)).thenReturn(Optional.of(x));
        return x;
    }

    @Test
    void eachCompanyReturnsToItsOwnDeskAndACompanyWithoutOneIsLeftOut() {
        UUID a = UUID.randomUUID(), c = UUID.randomUUID();
        Branch aAirport = b(a), cAirport = b(c), aCity = b(a);
        // same place both ways: each desk to itself
        var same = service.pairs(List.of(aAirport.id, cAirport.id), List.of(aAirport.id, cAirport.id));
        assertThat(same).extracting(p -> p[1].id).containsExactly(aAirport.id, cAirport.id);
        // return in the city where only company A has a desk: company C is left out
        var other = service.pairs(List.of(aAirport.id, cAirport.id), List.of(aCity.id));
        assertThat(other).hasSize(1);
        assertThat(other.get(0)[0].id).isEqualTo(aAirport.id);
        assertThat(other.get(0)[1].id).isEqualTo(aCity.id);
    }

    @Test
    void unknownIdsAndTooManyAreRefused() {
        UUID org = UUID.randomUUID();
        Branch x = b(org);
        UUID unknown = UUID.randomUUID();
        when(branches.findById(unknown)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.pairs(List.of(x.id, unknown), List.of(x.id))).isInstanceOf(ResourceNotFoundException.class);
        List<UUID> eleven = new ArrayList<>();
        for (int i = 0; i < 11; i++) eleven.add(b(org).id);
        assertThatThrownBy(() -> service.pairs(eleven, List.of(x.id))).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.pairs(List.of(), List.of(x.id))).isInstanceOf(BusinessRuleException.class);
    }
}
