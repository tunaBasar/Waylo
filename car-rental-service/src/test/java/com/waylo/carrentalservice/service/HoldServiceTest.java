package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.client.OrgInfo;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.*;
import com.waylo.carrentalservice.dto.CarDtos.HoldDto;
import com.waylo.carrentalservice.dto.CarDtos.HoldRequest;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.exception.ConflictException;
import com.waylo.carrentalservice.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.*;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class HoldServiceTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final BranchRepository branches = mock(BranchRepository.class);
    private final VehicleRepository vehicles = mock(VehicleRepository.class);
    private final CategoryRateRepository rates = mock(CategoryRateRepository.class);
    private final OneWayRouteRepository routes = mock(OneWayRouteRepository.class);
    private final CarDocumentRepository documents = mock(CarDocumentRepository.class);
    private final RentalRepository rentals = mock(RentalRepository.class);
    private final DriverLicenceRepository licences = mock(DriverLicenceRepository.class);
    private DriverLicence licence;
    private final Clock clock = Clock.fixed(Instant.parse("2027-02-01T00:00:00Z"), ZoneOffset.UTC);

    private final UUID orgId = UUID.randomUUID();
    private Branch branch;
    private Vehicle vehicle;
    private HoldService service;

    @BeforeEach
    void setUp() {
        branch = new Branch();
        branch.id = UUID.randomUUID();
        branch.organizationId = orgId;
        branch.openTime = LocalTime.of(8, 0);
        branch.closeTime = LocalTime.of(20, 0);
        branch.active = true;
        vehicle = new Vehicle();
        vehicle.id = UUID.randomUUID();
        vehicle.organizationId = orgId;
        vehicle.homeBranchId = branch.id;
        vehicle.brand = "Fiat";
        vehicle.model = "Egea";
        service = new HoldService(auth, new CarSettings(false, 15), clock, branches, vehicles, rates, routes, documents, rentals, licences);

        when(branches.findById(branch.id)).thenReturn(Optional.of(branch));
        when(auth.lookupOrEmpty(orgId)).thenReturn(Optional.of(new OrgInfo(orgId, "Acme", "ACTIVE", "CAR_RENTAL", "COMPANY")));
        when(rentals.findByIdempotencyKey(any())).thenReturn(Optional.empty());
        when(rentals.saveAndFlush(any(Rental.class))).thenAnswer(i -> i.getArgument(0));
        when(rentals.save(any(Rental.class))).thenAnswer(i -> i.getArgument(0));
        when(vehicles.findById(vehicle.id)).thenReturn(Optional.of(vehicle));
    }

    private void sellableSetup() {
        LocalDate far = LocalDate.of(2030, 1, 1);
        when(documents.findByOrganizationIdAndVehicleIdIsNull(orgId)).thenReturn(List.of(
                doc(DocumentType.RENTAL_AUTHORIZATION, null, far), doc(DocumentType.TAX_CERTIFICATE, null, null)));
        when(documents.findByVehicleIdIn(any())).thenReturn(List.of(
                doc(DocumentType.VEHICLE_REGISTRATION, vehicle.id, far),
                doc(DocumentType.RENTAL_INSURANCE, vehicle.id, far),
                doc(DocumentType.TRAFFIC_INSURANCE, vehicle.id, far)));
        CategoryRate rate = new CategoryRate();
        rate.dailyRate = new BigDecimal("100.00");
        rate.depositAmount = new BigDecimal("500.00");
        rate.currency = "TRY";
        rate.minDriverAge = 21;
        rate.minLicenseYears = 2;
        licence = new DriverLicence();
        licence.status = LicenceStatus.APPROVED;
        licence.licenceClass = "B";
        licence.birthDate = LocalDate.of(1990, 5, 5);
        licence.issueDate = LocalDate.of(2010, 5, 5);
        licence.expiryDate = LocalDate.of(2035, 1, 1);
        when(licences.findByUserId(any())).thenAnswer(i -> Optional.ofNullable(licence));
        when(rates.findByBranchIdAndCategoryAndTransmission(any(), any(), any())).thenReturn(Optional.of(rate));
        when(vehicles.lockCandidates(any(), any(), any())).thenReturn(List.of(vehicle));
        when(rentals.findBlocking(any(), any())).thenReturn(List.of());
    }

    private CarDocument doc(DocumentType type, UUID vehicleId, LocalDate until) {
        CarDocument d = new CarDocument();
        d.type = type;
        d.vehicleId = vehicleId;
        d.validUntil = until;
        d.status = DocumentStatus.APPROVED;
        d.createdAt = Instant.EPOCH;
        return d;
    }

    private HoldRequest request(String key, int age) {
        LocalDateTime pickup = LocalDateTime.of(2027, 2, 10, 10, 0);
        return new HoldRequest(branch.id, branch.id, CarCategory.ECONOMY, Transmission.MANUAL, pickup,
                pickup.plusDays(1).plusMinutes(30), age, UUID.randomUUID(), key, "corr");
    }

    @Test
    void hold_createsHeldRentalWithPricingFromRate() {
        sellableSetup();
        HoldDto dto = service.hold(request("k1", 30));
        assertThat(dto.status()).isEqualTo(RentalStatus.HELD);
        assertThat(dto.chargeableDays()).isEqualTo(2);
        assertThat(dto.totalAmount()).isEqualByComparingTo("200.00");
        assertThat(dto.expiresAt()).isEqualTo(clock.instant().plusSeconds(15 * 60));
        assertThat(dto.exampleModel()).isEqualTo("Fiat Egea veya benzeri");
    }

    @Test
    void hold_storesLicenceSnapshotOnRental() {
        sellableSetup();
        licence.fullName = "Ayse Demir";
        licence.reviewedAt = Instant.parse("2027-01-05T10:00:00Z");
        service.hold(request("k1", 30));
        verify(rentals).saveAndFlush(argThat(r -> "B".equals(r.licenceClass)
                && LocalDate.of(2035, 1, 1).equals(r.licenceExpiryDate)
                && Instant.parse("2027-01-05T10:00:00Z").equals(r.licenceVerifiedAt)
                && "Ayse Demir".equals(r.licenceFullName)));
    }

    @Test
    void hold_sameIdempotencyKeyReturnsExistingHold() {
        Rental existing = new Rental();
        existing.id = UUID.randomUUID();
        existing.vehicleId = vehicle.id;
        existing.pickupAt = Instant.parse("2027-02-10T07:00:00Z");
        existing.returnAt = Instant.parse("2027-02-11T07:00:00Z");
        existing.status = RentalStatus.HELD;
        existing.holdExpiresAt = clock.instant().plusSeconds(60);
        existing.totalAmount = BigDecimal.TEN;
        when(rentals.findByIdempotencyKey("dup")).thenReturn(Optional.of(existing));

        HoldDto dto = service.hold(request("dup", 30));

        assertThat(dto.holdId()).isEqualTo(existing.id);
        verify(rentals, never()).saveAndFlush(any());
    }

    @Test
    void hold_noFreeVehicle_is409() {
        sellableSetup();
        Rental overlapping = new Rental();
        overlapping.vehicleId = vehicle.id;
        overlapping.pickupBranchId = branch.id;
        overlapping.returnBranchId = branch.id;
        overlapping.pickupAt = Instant.parse("2027-02-10T00:00:00Z");
        overlapping.returnAt = Instant.parse("2027-02-12T00:00:00Z");
        when(rentals.findBlocking(any(), any())).thenReturn(List.of(overlapping));

        assertThatThrownBy(() -> service.hold(request("k2", 30)))
                .isInstanceOfSatisfying(ConflictException.class, e -> assertThat(e.getCode()).isEqualTo("NO_VEHICLE_AVAILABLE"));
    }

    @Test
    void hold_driverTooYoung_is422() {
        sellableSetup();
        licence.birthDate = LocalDate.of(2006, 2, 11); // 20 at pickup 2027-02-10, min 21
        licence.issueDate = LocalDate.of(2024, 3, 1);
        assertThatThrownBy(() -> service.hold(request("k3", 30)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("DRIVER_TOO_YOUNG"));
    }

    private void assertGate(String code) {
        assertThatThrownBy(() -> service.hold(request("gate", 30)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo(code));
        verify(rentals, never()).saveAndFlush(any());
    }

    @Test
    void hold_noLicence_isRequired() {
        sellableSetup();
        licence = null;
        assertGate("DRIVER_LICENCE_REQUIRED");
    }

    @Test
    void hold_pendingLicence_moreThan24hAhead_isAcceptedAndWaits() {
        sellableSetup();
        licence.status = LicenceStatus.PENDING;
        licence.fullName = "Ayse Demir";
        service.hold(request("k1", 30));
        // pickup 2027-02-10 10:00 Istanbul = 07:00Z, deadline 24 h earlier; no approved snapshot yet
        verify(rentals).saveAndFlush(argThat(r -> r.licencePending
                && Instant.parse("2027-02-09T07:00:00Z").equals(r.licenceDeadlineAt)
                && r.licenceClass == null && r.licenceFullName == null && r.licenceVerifiedAt == null
                && r.minLicenseYears == 2 && r.minDriverAge == 21 && r.driverAge == 36));
    }

    @Test
    void hold_pendingLicence_within24h_isPending() {
        sellableSetup();
        licence.status = LicenceStatus.PENDING;
        LocalDateTime pickup = LocalDateTime.of(2027, 2, 1, 18, 0); // 15:00Z, 15 h after the clock
        HoldRequest req = new HoldRequest(branch.id, branch.id, CarCategory.ECONOMY, Transmission.MANUAL, pickup,
                pickup.plusDays(1), 30, UUID.randomUUID(), "k2", "corr");
        assertThatThrownBy(() -> service.hold(req)).isInstanceOf(BusinessRuleException.class)
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("DRIVER_LICENCE_PENDING");
    }

    @Test
    void hold_pendingLicence_dataChecksRunOnUploadedData() {
        sellableSetup();
        licence.status = LicenceStatus.PENDING;
        licence.issueDate = LocalDate.of(2026, 5, 5); // under the 2 licence years of the rate
        assertGate("DRIVER_LICENCE_TOO_NEW");
    }

    @Test
    void hold_pendingForeignLicenceWithClassOther_isAccepted() {
        sellableSetup();
        licence.status = LicenceStatus.PENDING;
        licence.country = "DE";
        licence.licenceClass = "OTHER";
        service.hold(request("k1", 30));
        verify(rentals).saveAndFlush(argThat(r -> r.licencePending));
    }

    @Test
    void hold_approvedLicence_doesNotWait() {
        sellableSetup();
        service.hold(request("k1", 30));
        verify(rentals).saveAndFlush(argThat(r -> !r.licencePending && r.licenceDeadlineAt == null));
    }

    @Test
    void hold_rejectedLicence_isRejected() {
        sellableSetup();
        licence.status = LicenceStatus.REJECTED;
        licence.rejectReason = "Fotograf okunmuyor";
        assertGate("DRIVER_LICENCE_REJECTED");
    }

    @Test
    void hold_rejectedWinsOverExpired_orderIsKept() {
        sellableSetup();
        licence.status = LicenceStatus.REJECTED;
        licence.expiryDate = LocalDate.of(2020, 1, 1);
        assertGate("DRIVER_LICENCE_REJECTED");
    }

    @Test
    void hold_licenceExpiresDayBeforeReturn_isExpired() {
        sellableSetup();
        licence.expiryDate = LocalDate.of(2027, 2, 10); // return is 2027-02-11
        assertGate("DRIVER_LICENCE_EXPIRED");
    }

    @Test
    void hold_licenceExpiresOnReturnDay_isAccepted() {
        sellableSetup();
        licence.expiryDate = LocalDate.of(2027, 2, 11);
        assertThat(service.hold(request("exp-eq", 30)).status()).isEqualTo(RentalStatus.HELD);
    }

    @Test
    void hold_wrongClass_isClass() {
        sellableSetup();
        licence.licenceClass = "A";
        assertGate("DRIVER_LICENCE_CLASS");
    }

    @Test
    void hold_licenceOneDayShortOfMinYears_isTooNew() {
        sellableSetup();
        licence.issueDate = LocalDate.of(2025, 2, 11); // 1 year 364 days at pickup 2027-02-10, min 2
        assertGate("DRIVER_LICENCE_TOO_NEW");
    }

    @Test
    void hold_licenceExactlyMinYears_isAccepted() {
        sellableSetup();
        licence.issueDate = LocalDate.of(2025, 2, 10);
        assertThat(service.hold(request("years-eq", 30)).status()).isEqualTo(RentalStatus.HELD);
    }

    @Test
    void hold_birthdayOnPickupDay_isOldEnough() {
        sellableSetup();
        licence.birthDate = LocalDate.of(2006, 2, 10); // turns 21 on pickup day
        licence.issueDate = LocalDate.of(2024, 3, 1);
        HoldDto dto = service.hold(request("bday", 18));
        assertThat(dto.status()).isEqualTo(RentalStatus.HELD);
    }

    @Test
    void hold_selfDeclaredAgeIsIgnored_licenceAgeIsStored() {
        sellableSetup();
        service.hold(request("age", 99));
        verify(rentals).saveAndFlush(argThat(r -> r.driverAge == 36));
    }

    @Test
    void hold_individualPartnerWithGateClosed_is422() {
        sellableSetup();
        when(auth.lookupOrEmpty(orgId)).thenReturn(Optional.of(new OrgInfo(orgId, "Ali", "ACTIVE", "CAR_RENTAL", "INDIVIDUAL")));
        assertThatThrownBy(() -> service.hold(request("k4", 30)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("INDIVIDUAL_PARTNERS_DISABLED"));
    }

    @Test
    void hold_authDown_failsClosedAsNotSellable() {
        sellableSetup();
        when(auth.lookupOrEmpty(orgId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.hold(request("k5", 30)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("PARTNER_NOT_SELLABLE"));
    }

    @Test
    void hold_missingOrgDocument_isNotSellable() {
        sellableSetup();
        when(documents.findByOrganizationIdAndVehicleIdIsNull(orgId)).thenReturn(List.of());
        assertThatThrownBy(() -> service.hold(request("k6", 30)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("PARTNER_NOT_SELLABLE"));
    }

    @Test
    void hold_oneWayWithoutRoute_is422() {
        sellableSetup();
        Branch other = new Branch();
        other.id = UUID.randomUUID();
        other.organizationId = orgId;
        other.openTime = branch.openTime;
        other.closeTime = branch.closeTime;
        other.active = true;
        when(branches.findById(other.id)).thenReturn(Optional.of(other));
        when(routes.findByFromBranchIdAndToBranchId(branch.id, other.id)).thenReturn(Optional.empty());
        LocalDateTime pickup = LocalDateTime.of(2027, 2, 10, 10, 0);
        HoldRequest req = new HoldRequest(branch.id, other.id, CarCategory.ECONOMY, Transmission.MANUAL, pickup,
                pickup.plusDays(1), 30, UUID.randomUUID(), "k7", null);
        assertThatThrownBy(() -> service.hold(req))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("ROUTE_NOT_OFFERED"));
    }

    private Rental rental(RentalStatus status, Instant expires) {
        Rental r = new Rental();
        r.id = UUID.randomUUID();
        r.vehicleId = vehicle.id;
        r.pickupAt = Instant.parse("2027-02-10T07:00:00Z");
        r.returnAt = Instant.parse("2027-02-11T07:00:00Z");
        r.status = status;
        r.holdExpiresAt = expires;
        r.totalAmount = BigDecimal.TEN;
        when(rentals.findById(r.id)).thenReturn(Optional.of(r));
        return r;
    }

    @Test
    void confirm_unexpiredHeld_becomesConfirmed() {
        Rental r = rental(RentalStatus.HELD, clock.instant().plusSeconds(60));
        assertThat(service.confirm(r.id).status()).isEqualTo(RentalStatus.CONFIRMED);
    }

    @Test
    void confirm_expiredHold_isHoldExpired() {
        Rental r = rental(RentalStatus.HELD, clock.instant().minusSeconds(1));
        assertThatThrownBy(() -> service.confirm(r.id))
                .isInstanceOfSatisfying(ConflictException.class, e -> assertThat(e.getCode()).isEqualTo("HOLD_EXPIRED"));
    }

    @Test
    void confirm_alreadyExpiredStatus_isHoldExpired() {
        Rental r = rental(RentalStatus.EXPIRED, clock.instant().minusSeconds(100));
        assertThatThrownBy(() -> service.confirm(r.id))
                .isInstanceOfSatisfying(ConflictException.class, e -> assertThat(e.getCode()).isEqualTo("HOLD_EXPIRED"));
    }

    @Test
    void release_isIdempotent() {
        Rental r = rental(RentalStatus.CONFIRMED, clock.instant().plusSeconds(60));
        assertThat(service.release(r.id).status()).isEqualTo(RentalStatus.CANCELLED);
        assertThat(service.release(r.id).status()).isEqualTo(RentalStatus.CANCELLED);
    }

    @Test
    void release_refusedForAPickedUpRental_3112() {
        Rental r = rental(RentalStatus.CONFIRMED, clock.instant().plusSeconds(60));
        r.pickedUpAt = clock.instant();
        assertThatThrownBy(() -> service.release(r.id))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("RENTAL_PICKED_UP"));
        assertThat(r.status).isEqualTo(RentalStatus.CONFIRMED);
    }

    @Test
    void expireOverdue_marksHeldRentalsExpired() {
        Rental r = rental(RentalStatus.HELD, clock.instant().minusSeconds(5));
        when(rentals.findExpiredHolds(clock.instant())).thenReturn(List.of(r));
        assertThat(service.expireOverdue()).isEqualTo(1);
        assertThat(r.status).isEqualTo(RentalStatus.EXPIRED);
    }

    private Rental heldRental(RentalStatus status, Instant expires) {
        Rental r = new Rental();
        r.id = UUID.randomUUID();
        r.vehicleId = vehicle.id;
        r.pickupAt = Instant.parse("2027-02-10T07:00:00Z");
        r.returnAt = Instant.parse("2027-02-11T07:00:00Z");
        r.status = status;
        r.holdExpiresAt = expires;
        r.createdAt = clock.instant();
        r.totalAmount = BigDecimal.TEN;
        when(rentals.findById(r.id)).thenReturn(Optional.of(r));
        return r;
    }

    @Test
    void extend_movesExpiryAndPersists() {
        Rental r = heldRental(RentalStatus.HELD, clock.instant().plusSeconds(900));
        Instant until = clock.instant().plus(Duration.ofHours(24));
        HoldDto dto = service.extend(r.id, until);
        assertThat(dto.expiresAt()).isEqualTo(until);
        verify(rentals).save(r);
    }

    @Test
    void extend_neverShortens() {
        Instant current = clock.instant().plus(Duration.ofHours(24));
        Rental r = heldRental(RentalStatus.HELD, current);
        HoldDto dto = service.extend(r.id, clock.instant().plus(Duration.ofHours(2)));
        assertThat(dto.expiresAt()).isEqualTo(current);
        verify(rentals, never()).save(any());
    }

    @Test
    void extend_tooLong_is409() {
        Rental r = heldRental(RentalStatus.HELD, clock.instant().plusSeconds(900));
        assertThatThrownBy(() -> service.extend(r.id, clock.instant().plus(Duration.ofHours(24).plusMinutes(6))))
                .isInstanceOf(ConflictException.class).hasMessageContaining("24 hours");
    }

    @Test
    void extend_pastUntilOrNotHeld_is409() {
        Rental held = heldRental(RentalStatus.HELD, clock.instant().plusSeconds(900));
        assertThatThrownBy(() -> service.extend(held.id, clock.instant().minusSeconds(1)))
                .isInstanceOf(ConflictException.class);
        Rental confirmed = heldRental(RentalStatus.CONFIRMED, clock.instant().plusSeconds(900));
        assertThatThrownBy(() -> service.extend(confirmed.id, clock.instant().plusSeconds(3600)))
                .isInstanceOf(ConflictException.class);
        Rental expired = heldRental(RentalStatus.HELD, clock.instant().minusSeconds(1));
        assertThatThrownBy(() -> service.extend(expired.id, clock.instant().plusSeconds(3600)))
                .isInstanceOf(ConflictException.class);
    }
}
