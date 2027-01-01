package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.client.OrgInfo;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.*;
import com.waylo.carrentalservice.dto.CarDtos;
import com.waylo.carrentalservice.dto.CarDtos.HoldDto;
import com.waylo.carrentalservice.dto.CarDtos.HoldRequest;
import com.waylo.carrentalservice.dto.CarDtos.OfferResponse;
import com.waylo.carrentalservice.dto.CarDtos.PriceLine;
import com.waylo.carrentalservice.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.*;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** D125 CAR-SEASON-PRICES-CONTRACT 5: offer = hold = stored rental = rental answer, with a season. */
class SeasonOfferHoldTest {

    private static final LocalDate FAR = LocalDate.of(2030, 1, 1);
    private final AuthGateway auth = mock(AuthGateway.class);
    private final BranchRepository branches = mock(BranchRepository.class);
    private final VehicleRepository vehicles = mock(VehicleRepository.class);
    private final CategoryRateRepository rates = mock(CategoryRateRepository.class);
    private final OneWayRouteRepository routes = mock(OneWayRouteRepository.class);
    private final CarDocumentRepository documents = mock(CarDocumentRepository.class);
    private final RentalRepository rentals = mock(RentalRepository.class);
    private final DriverLicenceRepository licences = mock(DriverLicenceRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-05-01T00:00:00Z"), ZoneOffset.UTC);
    private final UUID orgId = UUID.randomUUID();
    private final AtomicReference<Rental> saved = new AtomicReference<>();
    private Branch branch;
    private CategoryRate rate;
    private OfferService offers;
    private HoldService holds;

    @BeforeEach
    void setUp() {
        branch = new Branch();
        branch.id = UUID.randomUUID();
        branch.organizationId = orgId;
        branch.openTime = LocalTime.of(8, 0);
        branch.closeTime = LocalTime.of(20, 0);
        branch.active = true;
        Vehicle v = new Vehicle();
        v.id = UUID.randomUUID();
        v.organizationId = orgId;
        v.homeBranchId = branch.id;
        v.brand = "Fiat";
        v.model = "Egea";
        v.category = CarCategory.ECONOMY;
        v.transmission = Transmission.MANUAL;
        v.fuelType = FuelType.PETROL;
        v.seatCount = 5;
        rate = new CategoryRate();
        rate.id = UUID.randomUUID();
        rate.organizationId = orgId;
        rate.branchId = branch.id;
        rate.category = CarCategory.ECONOMY;
        rate.transmission = Transmission.MANUAL;
        rate.dailyRate = new BigDecimal("1200.00");
        rate.depositAmount = new BigDecimal("500.00");
        rate.currency = "TRY";
        rate.minDriverAge = 21;
        rate.minLicenseYears = 2;
        CategoryRateSeason yaz = new CategoryRateSeason();
        yaz.id = UUID.randomUUID();
        yaz.rateId = rate.id;
        yaz.name = "Yaz";
        yaz.validFrom = LocalDate.of(2027, 6, 1);
        yaz.validTo = LocalDate.of(2027, 8, 31);
        yaz.dailyRate = new BigDecimal("1500.00");
        DriverLicence licence = new DriverLicence();
        licence.status = LicenceStatus.APPROVED;
        licence.licenceClass = "B";
        licence.birthDate = LocalDate.of(1990, 5, 5);
        licence.issueDate = LocalDate.of(2010, 5, 5);
        licence.expiryDate = LocalDate.of(2035, 1, 1);

        when(branches.findById(branch.id)).thenReturn(Optional.of(branch));
        when(auth.lookupOrEmpty(orgId)).thenReturn(Optional.of(new OrgInfo(orgId, "Acme", "ACTIVE", "CAR_RENTAL", "COMPANY")));
        when(documents.findByOrganizationIdAndVehicleIdIsNull(orgId)).thenReturn(List.of(
                doc(DocumentType.RENTAL_AUTHORIZATION, null), doc(DocumentType.TAX_CERTIFICATE, null)));
        when(documents.findByVehicleIdIn(any())).thenReturn(List.of(doc(DocumentType.VEHICLE_REGISTRATION, v.id),
                doc(DocumentType.RENTAL_INSURANCE, v.id), doc(DocumentType.TRAFFIC_INSURANCE, v.id)));
        when(vehicles.findByOrganizationIdAndActiveTrueOrderById(orgId)).thenReturn(List.of(v));
        when(vehicles.lockCandidates(any(), any(), any())).thenReturn(List.of(v));
        when(vehicles.findById(v.id)).thenReturn(Optional.of(v));
        when(rentals.findBlocking(any(), any())).thenReturn(List.of());
        when(rentals.findByIdempotencyKey(any())).thenReturn(Optional.empty());
        when(rentals.saveAndFlush(any(Rental.class))).thenAnswer(i -> { saved.set(i.getArgument(0)); return i.getArgument(0); });
        when(licences.findByUserId(any())).thenReturn(Optional.of(licence));
        when(rates.findByBranchIdAndCategoryAndTransmission(any(), any(), any())).thenReturn(Optional.of(rate));
        // the day range asked for is the one the rental can touch: 29 May to 2 June
        when(rates.seasonsTouching(eq(rate.id), eq(LocalDate.of(2027, 5, 29)), eq(LocalDate.of(2027, 6, 2))))
                .thenReturn(List.of(yaz));
        offers = new OfferService(auth, new CarSettings(false, 15), clock, branches, vehicles, rates, routes, documents, rentals);
        holds = new HoldService(auth, new CarSettings(false, 15), clock, branches, vehicles, rates, routes, documents,
                rentals, licences);
    }

    private CarDocument doc(DocumentType type, UUID vehicleId) {
        CarDocument d = new CarDocument();
        d.type = type;
        d.vehicleId = vehicleId;
        d.documentNumber = "N-" + type;
        d.validUntil = type == DocumentType.TAX_CERTIFICATE ? null : FAR;
        d.status = DocumentStatus.APPROVED;
        d.createdAt = Instant.EPOCH;
        return d;
    }

    @Test
    void offerHoldAndRentalCarryTheSameLinesAndTotal() {
        LocalDateTime pickup = LocalDateTime.of(2027, 5, 29, 10, 0);
        LocalDateTime ret = LocalDateTime.of(2027, 6, 3, 10, 0);
        List<PriceLine> expected = List.of(new PriceLine(3, new BigDecimal("1200.00"), null),
                new PriceLine(2, new BigDecimal("1500.00"), "Yaz"));

        OfferResponse offer = offers.offers(branch.id, branch.id, pickup, ret, 30).get(0);
        assertThat(offer.totalAmount()).isEqualByComparingTo("6600.00");
        assertThat(offer.dailyRate()).isEqualByComparingTo("1320.00");
        assertThat(offer.priceLines()).isEqualTo(expected);

        HoldDto hold = holds.hold(new HoldRequest(branch.id, branch.id, CarCategory.ECONOMY, Transmission.MANUAL, pickup,
                ret, 30, UUID.randomUUID(), "k-season", "corr"));
        assertThat(hold.totalAmount()).isEqualTo(offer.totalAmount());
        assertThat(hold.dailyRate()).isEqualTo(offer.dailyRate());
        assertThat(hold.priceLines()).isEqualTo(expected);

        Rental r = saved.get();
        assertThat(r.totalAmount).isEqualTo(offer.totalAmount());
        assertThat(r.priceLines).hasSize(2);
        assertThat(CarDtos.RentalResponse.of(r).priceLines()).isEqualTo(expected);
        assertThat(CarDtos.RentalResponse.of(r).dailyRate()).isEqualByComparingTo("1320.00");
    }

    @Test
    void aRentalBeforeV15ShowsOneLineOfItsDailyRate() {
        Rental old = new Rental();
        old.chargeableDays = 4;
        old.dailyRate = new BigDecimal("900.00");
        assertThat(CarDtos.priceLines(old)).containsExactly(new PriceLine(4, new BigDecimal("900.00"), null));
    }

    @Test
    void storedLinesReadBackFromJsonNumbers() {
        Rental r = new Rental();
        r.priceLines = List.of(new java.util.LinkedHashMap<>(java.util.Map.of("days", 2, "dailyRate", 1500.5)));
        assertThat(CarDtos.priceLines(r)).containsExactly(new PriceLine(2, new BigDecimal("1500.50"), null));
    }
}
