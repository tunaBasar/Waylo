package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.client.OrgInfo;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.*;
import com.waylo.carrentalservice.dto.CarDtos.PublicBranchResponse;
import com.waylo.carrentalservice.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.*;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class OfferServiceBranchSearchTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final BranchRepository branches = mock(BranchRepository.class);
    private final CarDocumentRepository documents = mock(CarDocumentRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-02-01T00:00:00Z"), ZoneOffset.UTC);
    private final UUID orgId = UUID.randomUUID();
    private OfferService service;

    @BeforeEach
    void setUp() {
        service = new OfferService(auth, new CarSettings(false, 15), clock, branches, mock(VehicleRepository.class),
                mock(CategoryRateRepository.class), mock(OneWayRouteRepository.class), documents, mock(RentalRepository.class));
        when(auth.lookupOrEmpty(orgId)).thenReturn(Optional.of(new OrgInfo(orgId, "Acme", "ACTIVE", "CAR_RENTAL", "COMPANY")));
        LocalDate far = LocalDate.of(2030, 1, 1);
        when(documents.findByOrganizationIdAndVehicleIdIsNull(orgId)).thenReturn(List.of(
                doc(DocumentType.RENTAL_AUTHORIZATION, far), doc(DocumentType.TAX_CERTIFICATE, null)));
        when(branches.findActive()).thenReturn(List.of(
                b("Ankara", "Esenboğa Havalimanı"), b("Ankara", "Kızılay"), b("İstanbul", "Esenler"),
                b("İstanbul", "Sabiha Gökçen Havalimanı"), b("İzmir", "Adnan Menderes Havalimanı")));
    }

    private Branch b(String city, String name) {
        Branch x = new Branch();
        x.id = UUID.randomUUID();
        x.organizationId = orgId;
        x.city = city;
        x.name = name;
        x.address = "adres";
        x.openTime = LocalTime.of(8, 0);
        x.closeTime = LocalTime.of(20, 0);
        return x;
    }

    private CarDocument doc(DocumentType type, LocalDate until) {
        CarDocument d = new CarDocument();
        d.type = type;
        d.validUntil = until;
        d.status = DocumentStatus.APPROVED;
        d.createdAt = Instant.EPOCH;
        return d;
    }

    @Test
    void blankOrNullQueryKeepsOldBehaviour() {
        assertThat(service.sellableBranches(null, null)).hasSize(5);
        List<PublicBranchResponse> all = service.sellableBranches(null, "   ");
        assertThat(all).extracting(PublicBranchResponse::name).containsExactly(
                "Esenboğa Havalimanı", "Kızılay", "Esenler", "Sabiha Gökçen Havalimanı", "Adnan Menderes Havalimanı");
        verify(branches, times(2)).findActive();
    }

    @Test
    void cityFilterFoldsTurkishLetters() {
        when(branches.findActive()).thenReturn(List.of(b("Antalya", "Havalimanı"), b("İstanbul", "Esenler"),
                b("Nevşehir", "Kapadokya Havalimanı")));
        assertThat(service.sellableBranches("Nevsehir", null)).extracting(PublicBranchResponse::city)
                .containsExactly("Nevşehir");
        assertThat(service.sellableBranches(" NEVŞEHİR ", null)).hasSize(1);
        assertThat(service.sellableBranches("ISTANBUL", null)).extracting(PublicBranchResponse::city)
                .containsExactly("İstanbul");
        assertThat(service.sellableBranches("  ", null)).hasSize(3);
        assertThat(service.sellableBranches("Izmir", null)).isEmpty();
    }

    @Test
    void turkishPrefixFindsCity() {
        assertThat(service.sellableBranches(null, "İst")).extracting(PublicBranchResponse::city)
                .containsOnly("İstanbul").hasSize(2);
    }

    @Test
    void asciiQueryFindsTurkishName() {
        assertThat(service.sellableBranches(null, "esenboga")).extracting(PublicBranchResponse::name)
                .containsExactly("Esenboğa Havalimanı");
        assertThat(service.sellableBranches(null, "gokcen")).extracting(PublicBranchResponse::name)
                .containsExactly("Sabiha Gökçen Havalimanı");
    }

    @Test
    void ordersByRankThenCityThenName() {
        assertThat(service.sellableBranches(null, "es")).extracting(PublicBranchResponse::name)
                .containsExactly("Esenboğa Havalimanı", "Esenler");
        assertThat(service.sellableBranches(null, "hava")).extracting(PublicBranchResponse::city)
                .containsExactly("Ankara", "İstanbul", "İzmir");
        assertThat(service.sellableBranches(null, "izmir")).hasSize(1);
    }

    @Test
    void noMatchReturnsEmpty() {
        assertThat(service.sellableBranches(null, "zzz")).isEmpty();
    }

    @Test
    void branchByIdReturnsSameResponseAsList() {
        PublicBranchResponse first = service.sellableBranches(null, null).get(1);
        assertThat(service.sellableBranch(first.id())).isEqualTo(first);
    }

    @Test
    void branchByIdUnknownOrNotInPublicListIs404() {
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> service.sellableBranch(UUID.randomUUID()))
                .isInstanceOfSatisfying(com.waylo.carrentalservice.exception.ApiException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("BRANCH_NOT_FOUND");
                    assertThat(e.getStatus().value()).isEqualTo(404);
                });
    }

    @Test
    void branchByIdOfUnsellableOrgIs404() {
        UUID otherOrg = UUID.randomUUID();
        when(auth.lookupOrEmpty(otherOrg)).thenReturn(Optional.empty());
        Branch hidden = b("Ankara", "Gizli");
        hidden.organizationId = otherOrg;
        when(branches.findActive()).thenReturn(List.of(hidden));
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> service.sellableBranch(hidden.id))
                .isInstanceOf(com.waylo.carrentalservice.exception.ApiException.class);
    }
}
