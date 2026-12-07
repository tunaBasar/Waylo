package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.client.OrgInfo;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.*;
import com.waylo.carrentalservice.dto.CarDtos.CityOfferResponse;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** SEARCH-DISCOVERY-CONTRACT 26: offers of every rental company in a city. */
class OfferServiceCityOffersTest {

    private static final LocalDateTime PICKUP = LocalDateTime.of(2027, 2, 10, 10, 0);
    private static final LocalDateTime RETURN = LocalDateTime.of(2027, 2, 12, 10, 0);
    private static final LocalDate FAR = LocalDate.of(2030, 1, 1);

    private final AuthGateway auth = mock(AuthGateway.class);
    private final BranchRepository branches = mock(BranchRepository.class);
    private final VehicleRepository vehicles = mock(VehicleRepository.class);
    private final CategoryRateRepository rates = mock(CategoryRateRepository.class);
    private final CarDocumentRepository documents = mock(CarDocumentRepository.class);
    private final RentalRepository rentals = mock(RentalRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-02-01T00:00:00Z"), ZoneOffset.UTC);
    private final List<Branch> active = new ArrayList<>();
    private final List<CarDocument> vehicleDocs = new ArrayList<>();
    private OfferService service;

    @BeforeEach
    void setUp() {
        service = new OfferService(auth, new CarSettings(false, 15), clock, branches, vehicles, rates,
                mock(OneWayRouteRepository.class), documents, rentals);
        when(branches.findActive()).thenReturn(active);
        when(documents.findByVehicleIdIn(any())).thenReturn(vehicleDocs);
    }

    private UUID org(String name, String status) {
        UUID id = UUID.randomUUID();
        when(auth.lookupOrEmpty(id)).thenReturn(Optional.of(new OrgInfo(id, name, status, "CAR_RENTAL", "COMPANY")));
        when(documents.findByOrganizationIdAndVehicleIdIsNull(id)).thenReturn(List.of(
                doc(null, DocumentType.RENTAL_AUTHORIZATION, FAR), doc(null, DocumentType.TAX_CERTIFICATE, null)));
        return id;
    }

    /** Active branch with one economy manual car and a rate of {@code daily} per day. */
    private Branch branch(UUID orgId, String city, String name, String daily, LocalTime open) {
        Branch b = new Branch();
        b.id = UUID.randomUUID();
        b.organizationId = orgId;
        b.city = city;
        b.name = name;
        b.address = name + " adres";
        b.openTime = open;
        b.closeTime = LocalTime.of(20, 0);
        active.add(b);
        when(branches.findById(b.id)).thenReturn(Optional.of(b));

        Vehicle v = new Vehicle();
        v.id = UUID.randomUUID();
        v.organizationId = orgId;
        v.homeBranchId = b.id;
        v.brand = "Fiat";
        v.model = "Egea";
        v.category = CarCategory.ECONOMY;
        v.transmission = Transmission.MANUAL;
        v.fuelType = FuelType.PETROL;
        v.seatCount = 5;
        List<Vehicle> fleet = new ArrayList<>(vehicles.findByOrganizationIdAndActiveTrueOrderById(orgId));
        fleet.add(v);
        when(vehicles.findByOrganizationIdAndActiveTrueOrderById(orgId)).thenReturn(fleet);
        for (DocumentType t : DocumentType.vehicleTypes()) vehicleDocs.add(doc(v.id, t, FAR));

        CategoryRate r = new CategoryRate();
        r.organizationId = orgId;
        r.branchId = b.id;
        r.category = CarCategory.ECONOMY;
        r.transmission = Transmission.MANUAL;
        r.currency = "TRY";
        r.dailyRate = new BigDecimal(daily);
        r.depositAmount = new BigDecimal("1000.00");
        r.minDriverAge = 21;
        r.minLicenseYears = 1;
        when(rates.findByBranchIdAndCategoryAndTransmission(b.id, CarCategory.ECONOMY, Transmission.MANUAL))
                .thenReturn(Optional.of(r));
        return b;
    }

    private CarDocument doc(UUID vehicleId, DocumentType type, LocalDate until) {
        CarDocument d = new CarDocument();
        d.vehicleId = vehicleId;
        d.type = type;
        d.documentNumber = "N-" + type;
        d.validUntil = until;
        d.status = DocumentStatus.APPROVED;
        d.createdAt = Instant.EPOCH;
        return d;
    }

    @Test
    void twoOrganizationsInOneCityAreMergedAndSortedByTotal() {
        UUID pusula = org("Pusula", "ACTIVE");
        UUID anka = org("Anka", "ACTIVE");
        Branch p = branch(pusula, "İstanbul", "Kadıköy", "900.00", LocalTime.of(8, 0));
        Branch a = branch(anka, "İstanbul", "Havalimanı", "700.00", LocalTime.of(8, 0));
        branch(anka, "Ankara", "Kızılay", "100.00", LocalTime.of(8, 0));

        List<CityOfferResponse> result = service.cityOffers("İstanbul", PICKUP, RETURN, 30);

        assertThat(result).extracting(CityOfferResponse::companyName).containsExactly("Anka", "Pusula");
        CityOfferResponse first = result.get(0);
        assertThat(first.branchName()).isEqualTo("Havalimanı");
        assertThat(first.branchAddress()).isEqualTo("Havalimanı adres");
        assertThat(first.pickupBranchId()).isEqualTo(a.id);
        assertThat(first.returnBranchId()).isEqualTo(a.id);
        assertThat(first.totalAmount()).isEqualByComparingTo("1400.00");
        assertThat(result.get(1).pickupBranchId()).isEqualTo(p.id);
    }

    @Test
    void asciiCityFindsTurkishCity() {
        branch(org("Pusula", "ACTIVE"), "İstanbul", "Kadıköy", "900.00", LocalTime.of(8, 0));
        assertThat(service.cityOffers("istanbul", PICKUP, RETURN, 30)).hasSize(1);
        assertThat(service.cityOffers(" ISTANBUL ", PICKUP, RETURN, 30)).hasSize(1);
    }

    @Test
    void branchClosedAtPickupIsSkipped() {
        UUID o = org("Pusula", "ACTIVE");
        branch(o, "İzmir", "Alsancak", "900.00", LocalTime.of(8, 0));
        branch(o, "İzmir", "Gece", "500.00", LocalTime.of(12, 0));

        assertThat(service.cityOffers("İzmir", PICKUP, RETURN, 30)).extracting(CityOfferResponse::branchName)
                .containsExactly("Alsancak");
    }

    @Test
    void requestInvalidForEveryBranchIsRejected() {
        branch(org("Pusula", "ACTIVE"), "İzmir", "Alsancak", "900.00", LocalTime.of(8, 0));
        assertThatThrownBy(() -> service.cityOffers("İzmir", RETURN, PICKUP, 30))
                .isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void unsellableOrganizationIsSkipped() {
        branch(org("Pusula", "ACTIVE"), "Antalya", "Lara", "900.00", LocalTime.of(8, 0));
        branch(org("Askıda", "SUSPENDED"), "Antalya", "Konyaaltı", "100.00", LocalTime.of(8, 0));

        assertThat(service.cityOffers("Antalya", PICKUP, RETURN, 30)).extracting(CityOfferResponse::companyName)
                .containsExactly("Pusula");
    }

    @Test
    void cityWithoutBranchesIsEmpty() {
        branch(org("Pusula", "ACTIVE"), "Antalya", "Lara", "900.00", LocalTime.of(8, 0));
        assertThat(service.cityOffers("Muş", PICKUP, RETURN, 30)).isEmpty();
        assertThat(service.cityOffers("Muş", RETURN, PICKUP, 30)).isEmpty();
    }

    @Test
    void companyNameFallsBackToBranchName() {
        UUID o = org(null, "ACTIVE");
        branch(o, "Bursa", "Nilüfer", "900.00", LocalTime.of(8, 0));
        assertThat(service.cityOffers("Bursa", PICKUP, RETURN, 30)).extracting(CityOfferResponse::companyName)
                .containsExactly("Nilüfer");
    }

    @Test
    void equalTotalsAreOrderedByCompanyThenBranch() {
        UUID zeta = org("Zeta", "ACTIVE");
        UUID alfa = org("Alfa", "ACTIVE");
        branch(zeta, "Bursa", "A Şube", "500.00", LocalTime.of(8, 0));
        branch(alfa, "Bursa", "Merkez", "500.00", LocalTime.of(8, 0));
        branch(alfa, "Bursa", "Havalimanı", "500.00", LocalTime.of(8, 0));

        assertThat(service.cityOffers("Bursa", PICKUP, RETURN, 30))
                .extracting(o -> o.companyName() + "/" + o.branchName())
                .containsExactly("Alfa/Havalimanı", "Alfa/Merkez", "Zeta/A Şube");
    }
}
