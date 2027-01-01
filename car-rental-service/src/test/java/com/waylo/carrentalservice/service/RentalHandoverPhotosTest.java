package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.domain.*;
import com.waylo.carrentalservice.dto.CarDtos;
import com.waylo.carrentalservice.event.CarReturnNoticeEvent;
import com.waylo.carrentalservice.event.OutboxWriter;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.exception.ResourceNotFoundException;
import com.waylo.carrentalservice.repository.*;
import com.waylo.carrentalservice.service.RentalReturnService.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockMultipartFile;

import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.*;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Car return lane 2: photos at the handover (A), facts for B, D and E, amounts in the customer notice (C). */
class RentalHandoverPhotosTest {

    private static final Instant NOW = Instant.parse("2027-03-10T12:00:00Z");
    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 4, 1, 2, (byte) 0xFF, (byte) 0xD9};

    private final AuthGateway auth = mock(AuthGateway.class);
    private final RentalRepository rentals = mock(RentalRepository.class);
    private final RentalReturnRepository returns = mock(RentalReturnRepository.class);
    private final RentalReturnPhotoRepository photos = mock(RentalReturnPhotoRepository.class);
    private final CategoryRateRepository rates = mock(CategoryRateRepository.class);
    private final OutboxWriter outbox = mock(OutboxWriter.class);
    private final List<RentalReturn> stored = new ArrayList<>();
    private final List<RentalReturnPhoto> files = new ArrayList<>();
    private final UUID orgId = UUID.randomUUID();
    private final UUID user = UUID.randomUUID();
    private Rental rental;
    private RentalReturnService service;

    @TempDir Path dir;

    @BeforeEach
    void setUp() {
        rental = new Rental();
        rental.id = UUID.randomUUID();
        rental.organizationId = orgId;
        rental.customerId = UUID.randomUUID();
        rental.pickupBranchId = UUID.randomUUID();
        rental.category = CarCategory.ECONOMY;
        rental.transmission = Transmission.MANUAL;
        rental.status = RentalStatus.CONFIRMED;
        rental.pickupAt = NOW.minus(Duration.ofDays(3));
        rental.returnAt = NOW.minus(Duration.ofHours(4));
        rental.pickedUpAt = NOW.minus(Duration.ofDays(3));
        rental.chargeableDays = 3;
        rental.dailyRate = new BigDecimal("1333.33");
        rental.depositAmount = new BigDecimal("5000.00");
        rental.currency = "TRY";
        rental.orderCorrelationId = UUID.randomUUID().toString();
        when(rentals.findById(rental.id)).thenReturn(Optional.of(rental));
        when(returns.findByRentalIdOrderByVersionAsc(rental.id)).thenAnswer(i -> List.copyOf(stored));
        when(returns.findFirstByRentalIdOrderByVersionDesc(rental.id))
                .thenAnswer(i -> stored.isEmpty() ? Optional.empty() : Optional.of(stored.get(stored.size() - 1)));
        when(returns.saveAndFlush(any(RentalReturn.class))).thenAnswer(i -> {
            RentalReturn r = i.getArgument(0);
            r.createdAt = NOW;
            stored.add(r);
            return r;
        });
        when(photos.save(any(RentalReturnPhoto.class))).thenAnswer(i -> { files.add(i.getArgument(0)); return i.getArgument(0); });
        when(photos.findByRentalId(rental.id)).thenAnswer(i -> List.copyOf(files));
        when(photos.findById(any())).thenAnswer(i -> files.stream().filter(p -> p.id.equals(i.getArgument(0))).findFirst());
        when(rates.findByBranchIdAndCategoryAndTransmission(any(), any(), any())).thenReturn(Optional.empty());
        service = new RentalReturnService(auth, rentals, returns, photos, rates, outbox, Clock.fixed(NOW, ZoneOffset.UTC), dir.toString());
    }

    private PhotoResponse pickupPhoto() {
        return service.uploadPickupPhoto(user, orgId, rental.id, new MockMultipartFile("file", "on.jpg", "image/jpeg", JPEG));
    }

    private ReturnRequest ret(List<UUID> photoIds, List<Charge> charges) {
        return new ReturnRequest(NOW.minus(Duration.ofMinutes(30)), null, null, null, null, ReturnCondition.NO_DAMAGE, null,
                charges, photoIds, null);
    }

    @Test
    void pickupPhotosAreStoredAsPickupUpToEightAndShownInTheFacts() {
        for (int i = 0; i < RentalReturnService.MAX_PICKUP_PHOTOS; i++) pickupPhoto();
        // D128: the counter staff takes the handover photos, so the desk check, never the owner-only fleet check
        verify(auth, atLeastOnce()).requireRentalDesk(user, orgId);
        verify(auth, never()).requireFleetManager(any(), any());
        assertThat(files).allMatch(p -> RentalReturnPhoto.KIND_PICKUP.equals(p.kind));
        assertThatThrownBy(this::pickupPhoto).isInstanceOfSatisfying(BusinessRuleException.class,
                e -> assertThat(e.getRuleCode()).isEqualTo("TOO_MANY_PHOTOS"));
        RentalFacts f = service.partnerDetail(user, orgId, rental.id).facts();
        assertThat(f.pickupPhotoIds()).hasSize(8);
        // the return photos stay their own eight
        service.uploadPhoto(user, orgId, rental.id, new MockMultipartFile("file", "back.jpg", "image/jpeg", JPEG));
        assertThat(files.get(8).kind).isEqualTo(RentalReturnPhoto.KIND_RETURN);
    }

    @Test
    void noPickupPhotoBeforeTheHandoverOrAfterTheReturn() {
        rental.pickedUpAt = null;
        assertThatThrownBy(this::pickupPhoto).hasFieldOrPropertyWithValue("ruleCode", "RENTAL_NOT_PICKED_UP");
        rental.pickedUpAt = NOW.minus(Duration.ofDays(3));
        service.record(user, orgId, rental.id, ret(List.of(), List.of()));
        assertThatThrownBy(this::pickupPhoto).hasFieldOrPropertyWithValue("ruleCode", "PICKUP_PHOTOS_CLOSED");
    }

    @Test
    void aPickupPhotoCannotBeListedAsAReturnPhoto() {
        UUID id = pickupPhoto().id();
        assertThatThrownBy(() -> service.record(user, orgId, rental.id, ret(List.of(id), List.of())))
                .hasFieldOrPropertyWithValue("ruleCode", "INVALID_PHOTO");
    }

    @Test
    void theRenterSeesThePickupPhotosButNotAReturnPhotoOutsideTheRecord() {
        UUID onPickup = pickupPhoto().id();
        UUID loose = service.uploadPhoto(user, orgId, rental.id, new MockMultipartFile("file", "x.jpg", "image/jpeg", JPEG)).id();
        assertThat(service.photo(rental.id, onPickup, null, rental.customerId, false).content()).isNotEmpty();
        assertThatThrownBy(() -> service.photo(rental.id, loose, null, rental.customerId, false))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.photo(rental.id, onPickup, null, UUID.randomUUID(), false))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void factsCarryOrderLastDayPriceAndTheDepositSentence() {
        rental.priceLines = List.of(new LinkedHashMap<>(Map.of("days", 2, "dailyRate", new BigDecimal("1200.00"))),
                new LinkedHashMap<>(Map.of("days", 1, "dailyRate", new BigDecimal("1600.00"), "season", "Yaz")));
        RentalFacts f = service.partnerDetail(user, orgId, rental.id).facts();
        assertThat(f.orderId()).hasToString(rental.orderCorrelationId);
        assertThat(f.lastDayRate()).isEqualByComparingTo("1600.00");
        assertThat(f.depositAmount()).isEqualByComparingTo("5000.00");
        assertThat(f.depositNotice()).isEqualTo(RentalReturnService.DEPOSIT_NOTICE)
                .contains("teslimde al\u0131r").contains("Waylo depozitoyu tutmaz");
        rental.priceLines = null;
        assertThat(service.partnerDetail(user, orgId, rental.id).facts().lastDayRate()).isEqualByComparingTo("1333.33");
    }

    @Test
    void theCustomerNoticeNamesTheExtraAmounts() {
        service.record(user, orgId, rental.id, ret(List.of(),
                List.of(new Charge("LATE", new BigDecimal("1600"), null), new Charge("FUEL", new BigDecimal("300.5"), null))));
        ArgumentCaptor<Object> events = ArgumentCaptor.forClass(Object.class);
        verify(outbox, atLeastOnce()).write(any(), any(), any(), any(), events.capture());
        CarReturnNoticeEvent notice = events.getAllValues().stream().filter(CarReturnNoticeEvent.class::isInstance)
                .map(CarReturnNoticeEvent.class::cast).findFirst().orElseThrow();
        assertThat(notice.getAmounts()).isEqualTo("LATE=1600.00;FUEL=300.50");
        assertThat(notice.getCurrency()).isEqualTo("TRY");
    }

    @Test
    void theRentalAnswerSaysPickedUpAndReturned() {
        CarDtos.RentalResponse r = CarDtos.RentalResponse.of(rental);
        assertThat(r.pickedUpAt()).isEqualTo(rental.pickedUpAt);
        assertThat(r.returnRecorded()).isFalse();
        assertThat(r.withReturnRecorded(true).returnRecorded()).isTrue();
    }
}
