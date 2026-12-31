package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.domain.DriverLicence;
import com.waylo.carrentalservice.domain.LicenceStatus;
import com.waylo.carrentalservice.domain.Rental;
import com.waylo.carrentalservice.event.LicenceDecidedEvent;
import com.waylo.carrentalservice.event.OutboxWriter;
import com.waylo.carrentalservice.exception.ApiException;
import com.waylo.carrentalservice.repository.DriverLicenceRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.file.Path;
import java.time.*;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** DECISIONS-3112 2.2 and 2.5 in DriverLicenceService: foreign upload, class choice, waiting rentals, deadline in the mail. */
class DriverLicenceServiceWaitingTest {

    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0x01, 0x02};

    private final DriverLicenceRepository licences = mock(DriverLicenceRepository.class);
    private final OutboxWriter outbox = mock(OutboxWriter.class);
    private final LicenceWaitService waits = mock(LicenceWaitService.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-02-01T09:00:00Z"), ZoneOffset.UTC);
    private final UUID user = UUID.randomUUID();

    @TempDir Path dir;

    private DriverLicenceService service() {
        when(licences.save(any(DriverLicence.class))).thenAnswer(i -> i.getArgument(0));
        return new DriverLicenceService(licences, clock, dir.toString(), outbox, waits);
    }

    private DriverLicence stored(String country, String cls) {
        DriverLicence l = new DriverLicence();
        l.id = UUID.randomUUID();
        l.userId = user;
        l.country = country;
        l.licenceClass = cls;
        l.status = LicenceStatus.PENDING;
        l.birthDate = LocalDate.of(1990, 1, 1);
        l.issueDate = LocalDate.of(2010, 1, 1);
        l.expiryDate = LocalDate.of(2035, 1, 1);
        when(licences.findById(l.id)).thenReturn(Optional.of(l));
        return l;
    }

    private static MockMultipartFile file(String name) {
        return new MockMultipartFile(name, name + ".jpg", "image/jpeg", JPEG);
    }

    @Test
    void foreignUpload_storesCountryClassOtherAndTheThirdFile() {
        when(licences.findByUserId(user)).thenReturn(Optional.empty());
        var r = service().upload(user, file("front"), file("back"), file("extra"), "Anna Müller", "OTHER",
                LocalDate.of(2000, 6, 1), LocalDate.of(2017, 7, 1), LocalDate.of(2030, 1, 1), "de");
        assertThat(r.country()).isEqualTo("DE");
        assertThat(r.licenceClass()).isEqualTo("OTHER");
        assertThat(r.hasExtraFile()).isTrue();
        assertThat(r.status()).isEqualTo(LicenceStatus.PENDING);
    }

    @Test
    void approveOther_withoutClass_is400_withClass_setsItAndChecksWaitingRentals() {
        DriverLicence l = stored("DE", "OTHER");
        DriverLicenceService s = service();
        assertThatThrownBy(() -> s.approve(UUID.randomUUID(), l.id, null))
                .isInstanceOf(ApiException.class).hasMessageContaining("B or BE");
        verify(waits, never()).onApproved(any());
        var r = s.approve(UUID.randomUUID(), l.id, "BE");
        assertThat(r.licenceClass()).isEqualTo("BE");
        assertThat(r.status()).isEqualTo(LicenceStatus.APPROVED);
        verify(waits).onApproved(l);
    }

    @Test
    void reject_carriesTheNearestDeadlineOfAWaitingRental() {
        DriverLicence l = stored("TR", "B");
        Rental w = new Rental();
        w.licenceDeadlineAt = Instant.parse("2027-02-09T07:00:00Z");
        when(waits.waiting(user)).thenReturn(List.of(w));
        service().reject(UUID.randomUUID(), l.id, "Fotoğraf okunmuyor");
        verify(outbox).write(eq("USER"), any(), eq("partner-events"), any(),
                argThat(e -> e instanceof LicenceDecidedEvent d && "REJECTED".equals(d.getDecision())
                        && Instant.parse("2027-02-09T07:00:00Z").equals(d.getDeadline())));
    }

    @Test
    void mine_tellsHowManyRentalsWait() {
        DriverLicence l = stored("TR", "B");
        when(licences.findByUserId(user)).thenReturn(Optional.of(l));
        Rental w = new Rental();
        w.licenceDeadlineAt = Instant.parse("2027-02-09T07:00:00Z");
        when(waits.waiting(user)).thenReturn(List.of(w, new Rental()));
        var r = service().mine(user);
        assertThat(r.waitingRentals()).isEqualTo(2);
        assertThat(r.nearestDeadline()).isEqualTo(Instant.parse("2027-02-09T07:00:00Z"));
    }

    @Test
    void adminList_filtersForeign_andSortsPendingByDeadline() {
        DriverLicence tr = stored("TR", "B");
        DriverLicence de = stored("DE", "OTHER");
        DriverLicence fr = stored("FR", "B");
        de.userId = UUID.randomUUID();
        fr.userId = UUID.randomUUID();
        when(licences.findByStatusOrderBySubmittedAt(LicenceStatus.PENDING)).thenReturn(List.of(tr, de, fr));
        Rental soon = new Rental();
        soon.licenceDeadlineAt = Instant.parse("2027-02-03T07:00:00Z");
        when(waits.waiting(fr.userId)).thenReturn(List.of(soon));
        var list = service().adminList(LicenceStatus.PENDING, "FOREIGN");
        assertThat(list).extracting(r -> r.country()).containsExactly("FR", "DE");
        assertThat(list.get(0).waitingRentals()).isEqualTo(1);
        assertThat(service().adminList(LicenceStatus.PENDING, "TR")).hasSize(1);
    }
}
