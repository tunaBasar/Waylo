package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.domain.*;
import com.waylo.carrentalservice.event.OutboxWriter;
import com.waylo.carrentalservice.event.PartnerDecisionEvent;
import com.waylo.carrentalservice.event.RentalReturnedEvent;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.exception.ConflictException;
import com.waylo.carrentalservice.exception.ResourceNotFoundException;
import com.waylo.carrentalservice.repository.*;
import com.waylo.carrentalservice.service.RentalPickupService.PickupRequest;
import com.waylo.carrentalservice.service.RentalReturnService.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.*;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** DECISIONS-3112 1.1, 1.3, 1.4, 1.6: pickup, return record with versions, outbox event, overdue reminders. */
class RentalReturnServiceTest {

    private static final Instant NOW = Instant.parse("2027-03-10T12:00:00Z");

    private final AuthGateway auth = mock(AuthGateway.class);
    private final RentalRepository rentals = mock(RentalRepository.class);
    private final RentalReturnRepository returns = mock(RentalReturnRepository.class);
    private final RentalReturnPhotoRepository photos = mock(RentalReturnPhotoRepository.class);
    private final CategoryRateRepository rates = mock(CategoryRateRepository.class);
    private final OutboxWriter outbox = mock(OutboxWriter.class);
    private final MutableClock clock = new MutableClock(NOW);
    private final List<RentalReturn> stored = new ArrayList<>();
    private final UUID orgId = UUID.randomUUID();
    private final UUID user = UUID.randomUUID();
    private Rental rental;
    private RentalReturnService service;
    private RentalPickupService pickups;

    @TempDir Path dir;

    @BeforeEach
    void setUp() {
        rental = new Rental();
        rental.id = UUID.randomUUID();
        rental.organizationId = orgId;
        rental.customerId = UUID.randomUUID();
        rental.pickupBranchId = UUID.randomUUID();
        rental.category = CarCategory.values()[0];
        rental.transmission = Transmission.values()[0];
        rental.status = RentalStatus.CONFIRMED;
        rental.pickupAt = NOW.minus(Duration.ofDays(3));
        rental.returnAt = NOW.minus(Duration.ofHours(1));
        rental.chargeableDays = 3;
        rental.kmLimitPerDay = 200;
        rental.currency = "TRY";
        rental.orderCorrelationId = UUID.randomUUID().toString();
        when(rentals.findById(rental.id)).thenReturn(Optional.of(rental));
        when(rentals.saveAndFlush(any(Rental.class))).thenAnswer(i -> i.getArgument(0));
        when(returns.findByRentalIdOrderByVersionAsc(rental.id)).thenAnswer(i -> List.copyOf(stored));
        when(returns.findFirstByRentalIdOrderByVersionDesc(rental.id))
                .thenAnswer(i -> stored.isEmpty() ? Optional.empty() : Optional.of(stored.get(stored.size() - 1)));
        when(returns.saveAndFlush(any(RentalReturn.class))).thenAnswer(i -> {
            RentalReturn r = i.getArgument(0);
            r.createdAt = clock.instant();
            stored.add(r);
            return r;
        });
        when(returns.rentalIdsWithReturn(any())).thenAnswer(i -> stored.isEmpty() ? List.of() : List.of(rental.id));
        when(photos.save(any(RentalReturnPhoto.class))).thenAnswer(i -> i.getArgument(0));
        CategoryRate rate = new CategoryRate();
        rate.extraKmFee = new BigDecimal("4.50");
        when(rates.findByBranchIdAndCategoryAndTransmission(any(), any(), any())).thenReturn(Optional.of(rate));
        service = new RentalReturnService(auth, rentals, returns, photos, rates, outbox, clock, dir.toString());
        pickups = new RentalPickupService(rentals, clock);
    }

    private ReturnRequest req(ReturnCondition c, String note, List<UUID> photoIds) {
        return new ReturnRequest(NOW.minus(Duration.ofMinutes(30)), 1000, 1700, 8, 6, c, note,
                List.of(new Charge("KM", new BigDecimal("450"), null)), photoIds, null);
    }

    // ---- pickup (1.1)

    @Test
    void pickupMarksTheRentalOnceAndIsIdempotent() {
        var first = pickups.pickup(rental.id, new PickupRequest(1000, 8));
        assertThat(first.alreadyPickedUp()).isFalse();
        assertThat(rental.pickedUpAt).isEqualTo(NOW);
        clock.advance(Duration.ofMinutes(5));
        var second = pickups.pickup(rental.id, new PickupRequest(2000, 3));
        assertThat(second.alreadyPickedUp()).isTrue();
        assertThat(second.pickedUpAt()).isEqualTo(NOW);
        assertThat(rental.pickupOdometer).isEqualTo(1000);
        assertThat(rental.pickupFuel).isEqualTo(8);
    }

    @Test
    void pickupRefusesARentalThatIsNotConfirmed() {
        rental.status = RentalStatus.CANCELLED;
        assertThatThrownBy(() -> pickups.pickup(rental.id, null))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("RENTAL_NOT_CONFIRMED"));
        assertThat(rental.pickedUpAt).isNull();
    }

    @Test
    void pickupRefusesARentalWhoseLicenceIsNotApproved() {
        rental.licencePending = true;
        assertThatThrownBy(() -> pickups.pickup(rental.id, null))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("DRIVER_LICENCE_NOT_APPROVED"));
        assertThat(rental.pickedUpAt).isNull();
    }

    @Test
    void pickupRefusesFuelOutsideEighths() {
        assertThatThrownBy(() -> pickups.pickup(rental.id, new PickupRequest(null, 9)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("INVALID_FUEL"));
    }

    // ---- return record (1.3)

    @Test
    void recordWritesVersionOneAndOneOutboxEvent() {
        rental.pickedUpAt = NOW.minus(Duration.ofDays(3));
        ReturnDetail d = service.record(user, orgId, rental.id, req(ReturnCondition.NO_DAMAGE, null, List.of()));
        assertThat(d.current().version()).isEqualTo(1);
        assertThat(d.current().chargesTotal()).isEqualByComparingTo("450.00");
        assertThat(d.current().chargesNotice()).isEqualTo("Bu tutarları Waylo tahsil etmez, depozitonuzdan firma düşer.");
        assertThat(d.facts().allowedKm()).isEqualTo(600);
        assertThat(d.facts().extraKmFee()).isEqualByComparingTo("4.50");
        assertThat(d.facts().phase()).isEqualTo(Phase.COMPLETED);
        assertThat(d.facts().moneyNotice()).isNull();
        verify(outbox).write(eq("RENTAL"), eq(rental.id.toString()), eq("car-rental-events"), eq(rental.id.toString()),
                argThat(e -> e instanceof RentalReturnedEvent r && r.getRecordVersion() == 1 && r.getPickedUpAt() != null));
    }

    @Test
    void damageNeedsANoteAndAPhoto() {
        rental.pickedUpAt = NOW.minus(Duration.ofDays(3));
        assertThatThrownBy(() -> service.record(user, orgId, rental.id, req(ReturnCondition.DAMAGE, null, List.of(UUID.randomUUID()))))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("DAMAGE_NOTE_REQUIRED"));
        assertThatThrownBy(() -> service.record(user, orgId, rental.id, req(ReturnCondition.DAMAGE, "Sağ kapı çizik", List.of())))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("DAMAGE_PHOTO_REQUIRED"));
        verifyNoInteractions(outbox);
    }

    @Test
    void returnTimeAndConditionAreRequired() {
        rental.pickedUpAt = NOW.minus(Duration.ofDays(3));
        assertThatThrownBy(() -> service.record(user, orgId, rental.id,
                new ReturnRequest(null, null, null, null, null, ReturnCondition.NO_DAMAGE, null, null, null, null)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("RETURN_TIME_REQUIRED"));
        assertThatThrownBy(() -> service.record(user, orgId, rental.id,
                new ReturnRequest(NOW, null, null, null, null, null, null, null, null, null)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("CONDITION_REQUIRED"));
    }

    @Test
    void atMostEightPhotosAndUnknownChargeTypesAreRefused() {
        rental.pickedUpAt = NOW.minus(Duration.ofDays(3));
        List<UUID> nine = new ArrayList<>();
        for (int i = 0; i < 9; i++) nine.add(UUID.randomUUID());
        assertThatThrownBy(() -> service.record(user, orgId, rental.id, req(ReturnCondition.NO_DAMAGE, null, nine)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("TOO_MANY_PHOTOS"));
        assertThatThrownBy(() -> service.record(user, orgId, rental.id, new ReturnRequest(NOW, null, null, null, null,
                ReturnCondition.NO_DAMAGE, null, List.of(new Charge("TIP", BigDecimal.TEN, null)), null, null)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("INVALID_CHARGE"));
    }

    @Test
    void damageWithAStoredPhotoIsAccepted() {
        rental.pickedUpAt = NOW.minus(Duration.ofDays(3));
        byte[] jpeg = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 4, 1, 2, (byte) 0xFF, (byte) 0xD9}; // a tiny well-formed JPEG
        PhotoResponse p = service.uploadPhoto(user, orgId, rental.id, new MockMultipartFile("file", "kapi.jpg", "image/jpeg", jpeg));
        RentalReturnPhoto saved = new RentalReturnPhoto();
        saved.id = p.id();
        saved.rentalId = rental.id;
        when(photos.findById(p.id())).thenReturn(Optional.of(saved));
        ReturnDetail d = service.record(user, orgId, rental.id, req(ReturnCondition.DAMAGE, "Sağ kapı çizik", List.of(p.id())));
        assertThat(d.current().photoIds()).containsExactly(p.id());
    }

    @Test
    void aPdfIsNotAPhoto() {
        byte[] pdf = {0x25, 0x50, 0x44, 0x46, 1};
        assertThatThrownBy(() -> service.uploadPhoto(user, orgId, rental.id, new MockMultipartFile("file", "x.pdf", "application/pdf", pdf)))
                .hasMessageContaining("JPEG and PNG");
    }

    @Test
    void correctionWithin24HoursAddsAVersionAndKeepsTheOldOne() {
        rental.pickedUpAt = NOW.minus(Duration.ofDays(3));
        service.record(user, orgId, rental.id, req(ReturnCondition.NO_DAMAGE, null, List.of()));
        clock.advance(Duration.ofHours(23));
        ReturnDetail d = service.record(user, orgId, rental.id, req(ReturnCondition.NO_DAMAGE, "Düzeltme", List.of()));
        assertThat(d.versions()).hasSize(2);
        assertThat(d.current().version()).isEqualTo(2);
        assertThat(d.versions().get(0).note()).isNull();
        clock.advance(Duration.ofHours(2));
        assertThatThrownBy(() -> service.record(user, orgId, rental.id, req(ReturnCondition.NO_DAMAGE, null, List.of())))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("RETURN_CORRECTION_CLOSED"));
    }

    @Test
    void aRentalNotYetPickedUpHasNoReturn() {
        rental.pickupAt = NOW.plus(Duration.ofDays(1));
        assertThatThrownBy(() -> service.record(user, orgId, rental.id, req(ReturnCondition.NO_DAMAGE, null, List.of())))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("RENTAL_NOT_PICKED_UP"));
    }

    @Test
    void anOldScannedRentalCanBeRecordedAndTheEventSaysNoPickup() {
        // scanned before the change: no pickup time, the escrow was released at the scan (1.8)
        service.record(user, orgId, rental.id, req(ReturnCondition.NO_DAMAGE, null, List.of()));
        verify(outbox).write(any(), any(), any(), any(), argThat(e -> e instanceof RentalReturnedEvent r && r.getPickedUpAt() == null));
        assertThat(service.partnerDetail(user, orgId, rental.id).facts().moneyNotice())
                .isEqualTo("Teslimde QR kodu okutulmamış. Bu kiralamanın parası dönüş kaydıyla açılmaz.");
    }

    @Test
    void otherCompanyGetsNotFound() {
        assertThatThrownBy(() -> service.record(user, UUID.randomUUID(), rental.id, req(ReturnCondition.NO_DAMAGE, null, List.of())))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    // ---- operations (1.6)

    @Test
    void pickupValuesAreTakenTheFirstTimeOnly() {
        rental.pickedUpAt = NOW.minus(Duration.ofHours(1));
        when(rentals.save(any(Rental.class))).thenAnswer(i -> i.getArgument(0));
        RentalFacts f = service.pickupValues(user, orgId, rental.id, new PickupValues(12000, 6));
        assertThat(f.pickupOdometer()).isEqualTo(12000);
        assertThat(f.pickupFuel()).isEqualTo(6);
        f = service.pickupValues(user, orgId, rental.id, new PickupValues(99999, 2));
        assertThat(f.pickupOdometer()).isEqualTo(12000);
        assertThat(f.pickupFuel()).isEqualTo(6);
        verify(auth, times(2)).requireFleetManager(user, orgId);
    }

    @Test
    void pickupValuesNeedAPickedUpOwnRental() {
        assertThatThrownBy(() -> service.pickupValues(user, orgId, rental.id, new PickupValues(100, null)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("RENTAL_NOT_PICKED_UP"));
        rental.pickedUpAt = NOW;
        assertThatThrownBy(() -> service.pickupValues(user, UUID.randomUUID(), rental.id, new PickupValues(100, null)))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.pickupValues(user, orgId, rental.id, new PickupValues(null, 9)))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("INVALID_FUEL"));
    }

    @Test
    void operationsNeedAReasonAndOnlyRecordOnce() {
        rental.pickedUpAt = NOW.minus(Duration.ofDays(3));
        assertThatThrownBy(() -> service.adminRecord(user, rental.id, req(ReturnCondition.NO_DAMAGE, null, List.of())))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("REASON_REQUIRED"));
        ReturnRequest withReason = new ReturnRequest(NOW, null, null, null, null, ReturnCondition.NO_DAMAGE, null, null, null,
                "Firma telefonda onayladı");
        ReturnDetail d = service.adminRecord(user, rental.id, withReason);
        assertThat(d.current().byOperations()).isTrue();
        assertThat(d.current().operationsReason()).isEqualTo("Firma telefonda onayladı");
        assertThatThrownBy(() -> service.adminRecord(user, rental.id, withReason)).isInstanceOf(ConflictException.class);
        // the company cannot correct an operations record, not even inside the 24 hours
        assertThatThrownBy(() -> service.record(user, orgId, rental.id, req(ReturnCondition.NO_DAMAGE, null, List.of())))
                .isInstanceOfSatisfying(ConflictException.class, e -> assertThat(e.getCode()).isEqualTo("RETURN_ALREADY_RECORDED"));
    }

    @Test
    void overdueAfterThreeHoursAndRemindersAtMostDailyAndFiveTimes() {
        rental.pickedUpAt = NOW.minus(Duration.ofDays(3));
        rental.returnAt = NOW.minus(Duration.ofHours(4));
        when(rentals.findReturnOverdue(any())).thenReturn(List.of(rental));
        assertThat(RentalReturnService.phase(rental, false, NOW)).isEqualTo(Phase.RETURN_PENDING);
        assertThat(service.overdue()).extracting(OverdueRental::rentalId).containsExactly(rental.id);
        assertThat(service.remindOverdue()).isEqualTo(1);
        assertThat(service.remindOverdue()).isZero(); // same day
        for (int i = 0; i < 6; i++) {
            clock.advance(Duration.ofHours(25));
            service.remindOverdue();
        }
        assertThat(rental.returnRemindersSent).isEqualTo(5);
        verify(outbox, times(5)).write(eq("ORGANIZATION"), any(), eq("partner-events"), any(),
                argThat(e -> e instanceof PartnerDecisionEvent p && "RENTAL_RETURN".equals(p.getSubjectType())));
    }

    @Test
    void onRentWithinThreeHoursIsNotOverdue() {
        rental.pickedUpAt = NOW.minus(Duration.ofDays(3));
        rental.returnAt = NOW.minus(Duration.ofHours(2));
        assertThat(RentalReturnService.phase(rental, false, NOW)).isEqualTo(Phase.ON_RENT);
        rental.pickedUpAt = null;
        assertThat(RentalReturnService.phase(rental, false, NOW)).isEqualTo(Phase.TO_PICK_UP);
    }

    // ---- customer (1.5)

    @Test
    void customerSeesOnlyTheCurrentVersionOfOwnRental() {
        rental.pickedUpAt = NOW.minus(Duration.ofDays(3));
        service.record(user, orgId, rental.id, req(ReturnCondition.NO_DAMAGE, null, List.of()));
        service.record(user, orgId, rental.id, req(ReturnCondition.NO_DAMAGE, "Düzeltme", List.of()));
        ReturnDetail d = service.customerDetail(rental.customerId, rental.id);
        assertThat(d.versions()).hasSize(1);
        assertThat(d.current().version()).isEqualTo(2);
        assertThatThrownBy(() -> service.customerDetail(UUID.randomUUID(), rental.id)).isInstanceOf(ResourceNotFoundException.class);
    }

    static final class MutableClock extends Clock {
        private Instant now;
        MutableClock(Instant now) { this.now = now; }
        void advance(Duration d) { now = now.plus(d); }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    @Test
    void returnInTheMinuteOfThePickupScanIsAccepted_anEarlierMinuteIsNot() {
        // live run 31.12: scan at 20:30:41, the form sends 20:30; that is not before the pickup
        Rental r = new Rental();
        r.pickedUpAt = NOW.plusSeconds(41);
        var same = new ReturnRequest(NOW, null, null, null, null, ReturnCondition.NO_DAMAGE, null, null, null, null);
        RentalReturnService.validate(r, same, NOW.plusSeconds(60));
        var before = new ReturnRequest(NOW.minusSeconds(60), null, null, null, null, ReturnCondition.NO_DAMAGE, null, null, null, null);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> RentalReturnService.validate(r, before, NOW.plusSeconds(60)))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("teslim zamanından önce");
    }
}
