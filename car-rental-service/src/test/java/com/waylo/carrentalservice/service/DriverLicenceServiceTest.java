package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.domain.DriverLicence;
import com.waylo.carrentalservice.domain.LicenceStatus;
import com.waylo.carrentalservice.exception.ApiException;
import com.waylo.carrentalservice.exception.ConflictException;
import com.waylo.carrentalservice.repository.DriverLicenceRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class DriverLicenceServiceTest {

    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0x01, 0x02};
    private static final byte[] PNG = {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D};

    private final DriverLicenceRepository licences = mock(DriverLicenceRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-02-01T09:00:00Z"), ZoneOffset.UTC);
    private final UUID user = UUID.randomUUID();
    private final UUID admin = UUID.randomUUID();

    private DriverLicenceService service(Path dir) {
        when(licences.save(any(DriverLicence.class))).thenAnswer(i -> i.getArgument(0));
        when(licences.findByUserId(any())).thenReturn(Optional.empty());
        return new DriverLicenceService(licences, clock, dir.toString(), outbox, waits);
    }

    private final LicenceWaitService waits = mock(LicenceWaitService.class);

    private final com.waylo.carrentalservice.event.OutboxWriter outbox = mock(com.waylo.carrentalservice.event.OutboxWriter.class);

    private static MockMultipartFile file(String name, byte[] content) {
        return new MockMultipartFile(name, name + ".jpg", "image/jpeg", content);
    }

    private static Path store(Path dir) {
        return dir.resolve("driver-licences");
    }

    private long fileCount(Path dir) throws Exception {
        if (!Files.exists(store(dir))) return 0;
        try (var files = Files.list(store(dir))) {
            return files.count();
        }
    }

    private Object upload(DriverLicenceService s, byte[] front, byte[] back) {
        return s.upload(user, file("front", front), file("back", back), " Ayse Yilmaz ", "B",
                LocalDate.of(1995, 3, 3), LocalDate.of(2015, 6, 1), LocalDate.of(2035, 6, 1));
    }

    @Test
    void uploadAgainAfterRejection_movesTheUploadTimeAndTheAdminRowShowsIt(@TempDir Path dir) {
        DriverLicenceService s = service(dir);
        DriverLicence old = new DriverLicence();
        old.id = UUID.randomUUID();
        old.userId = user;
        old.status = LicenceStatus.REJECTED;
        old.rejectReason = "Bulanık";
        old.createdAt = Instant.parse("2027-01-20T09:00:00Z");
        old.submittedAt = old.createdAt;
        old.frontStorageKey = "old-front";
        old.backStorageKey = "old-back";
        when(licences.findByUserId(user)).thenReturn(Optional.of(old));

        upload(s, JPEG, PNG);

        assertThat(old.submittedAt).isEqualTo(clock.instant());
        assertThat(old.createdAt).isEqualTo(Instant.parse("2027-01-20T09:00:00Z"));
        assertThat(old.status).isEqualTo(LicenceStatus.PENDING);
        assertThat(com.waylo.carrentalservice.dto.LicenceDtos.AdminLicenceResponse.of(old).createdAt()).isEqualTo(clock.instant());
        assertThat(com.waylo.carrentalservice.dto.LicenceDtos.LicenceResponse.of(old).createdAt()).isEqualTo(clock.instant());
    }

    @Test
    void pendingListIsOrderedByTheLatestUpload(@TempDir Path dir) {
        DriverLicenceService s = service(dir);
        when(licences.findByStatusOrderBySubmittedAt(LicenceStatus.PENDING)).thenReturn(java.util.List.of());
        s.adminList(LicenceStatus.PENDING);
        verify(licences).findByStatusOrderBySubmittedAt(LicenceStatus.PENDING);
    }

    @Test
    void upload_valid_isStoredPendingWithTwoFiles(@TempDir Path dir) throws Exception {
        DriverLicenceService s = service(dir);
        var res = s.upload(user, file("front", JPEG), file("back", PNG), " Ayse Yilmaz ", "BE",
                LocalDate.of(1995, 3, 3), LocalDate.of(2015, 6, 1), LocalDate.of(2035, 6, 1));
        assertThat(res.status()).isEqualTo(LicenceStatus.PENDING);
        assertThat(res.fullName()).isEqualTo("Ayse Yilmaz");
        assertThat(res.licenceClass()).isEqualTo("BE");
        assertThat(fileCount(dir)).isEqualTo(2);
        verify(licences).save(argThat(l -> l.userId.equals(user) && "image/png".equals(l.backContentType)
                && "image/jpeg".equals(l.frontContentType)));
    }

    @Test
    void upload_pdf_isUnsupportedAndNothingStored(@TempDir Path dir) throws Exception {
        DriverLicenceService s = service(dir);
        assertThatThrownBy(() -> upload(s, "%PDF-1.4".getBytes(), JPEG))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
                    assertThat(e.getCode()).isEqualTo("UNSUPPORTED_FILE_TYPE");
                });
        assertThat(fileCount(dir)).isZero();
        verify(licences, never()).save(any());
    }

    @Test
    void upload_missingBack_isEmptyFile(@TempDir Path dir) {
        DriverLicenceService s = service(dir);
        assertThatThrownBy(() -> s.upload(user, file("front", JPEG), null, "Ayse", "B",
                LocalDate.of(1995, 3, 3), LocalDate.of(2015, 6, 1), LocalDate.of(2035, 6, 1)))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getCode()).isEqualTo("EMPTY_FILE"));
    }

    @Test
    void upload_invalidDates_isInvalidLicenceBeforeAnyFileIsWritten(@TempDir Path dir) throws Exception {
        DriverLicenceService s = service(dir);
        assertThatThrownBy(() -> s.upload(user, file("front", JPEG), file("back", JPEG), "Ayse", "B",
                LocalDate.of(1995, 3, 3), LocalDate.of(2015, 6, 1), LocalDate.of(2027, 2, 1)))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(e.getCode()).isEqualTo("INVALID_LICENCE");
                });
        assertThat(fileCount(dir)).isZero();
    }

    @Test
    void upload_again_replacesRecordAndOldFilesAndResetsReview(@TempDir Path dir) throws Exception {
        DriverLicenceService s = service(dir);
        upload(s, JPEG, JPEG);
        var captor = org.mockito.ArgumentCaptor.forClass(DriverLicence.class);
        verify(licences).save(captor.capture());
        DriverLicence first = captor.getValue();
        UUID id = first.id;
        String oldFront = first.frontStorageKey;
        String oldBack = first.backStorageKey;
        first.status = LicenceStatus.REJECTED;
        first.rejectReason = "Bulanik";
        first.reviewedBy = admin;
        first.reviewedAt = clock.instant();
        when(licences.findByUserId(user)).thenReturn(Optional.of(first));

        upload(s, PNG, PNG);

        assertThat(first.id).isEqualTo(id);
        assertThat(first.status).isEqualTo(LicenceStatus.PENDING);
        assertThat(first.rejectReason).isNull();
        assertThat(first.reviewedBy).isNull();
        assertThat(first.reviewedAt).isNull();
        assertThat(Files.exists(store(dir).resolve(oldFront))).isFalse();
        assertThat(Files.exists(store(dir).resolve(oldBack))).isFalse();
        assertThat(fileCount(dir)).isEqualTo(2);
    }

    @Test
    void mine_otherUsersRecordIsNeverReturned(@TempDir Path dir) {
        DriverLicenceService s = service(dir);
        DriverLicence other = new DriverLicence();
        other.userId = UUID.randomUUID();
        when(licences.findByUserId(other.userId)).thenReturn(Optional.of(other));
        assertThatThrownBy(() -> s.mine(user))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND);
                    assertThat(e.getCode()).isEqualTo("DRIVER_LICENCE_NOT_FOUND");
                });
        assertThatThrownBy(() -> s.ownFile(user, "front")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> s.delete(user)).isInstanceOf(ApiException.class);
        verify(licences, never()).delete(any());
    }

    @Test
    void ownFile_returnsOwnImage(@TempDir Path dir) {
        DriverLicenceService s = service(dir);
        upload(s, JPEG, PNG);
        var captor = org.mockito.ArgumentCaptor.forClass(DriverLicence.class);
        verify(licences).save(captor.capture());
        when(licences.findByUserId(user)).thenReturn(Optional.of(captor.getValue()));

        var back = s.ownFile(user, "back");
        assertThat(back.content()).isEqualTo(PNG);
        assertThat(back.contentType()).isEqualTo("image/png");
        assertThatThrownBy(() -> s.ownFile(user, "../x")).isInstanceOf(ApiException.class);
    }

    @Test
    void delete_removesRecordAndFiles(@TempDir Path dir) throws Exception {
        DriverLicenceService s = service(dir);
        upload(s, JPEG, JPEG);
        var captor = org.mockito.ArgumentCaptor.forClass(DriverLicence.class);
        verify(licences).save(captor.capture());
        when(licences.findByUserId(user)).thenReturn(Optional.of(captor.getValue()));

        s.delete(user);

        verify(licences).delete(captor.getValue());
        assertThat(fileCount(dir)).isZero();
    }

    private DriverLicence pending() {
        DriverLicence l = new DriverLicence();
        l.id = UUID.randomUUID();
        l.userId = user;
        l.status = LicenceStatus.PENDING;
        when(licences.findById(l.id)).thenReturn(Optional.of(l));
        return l;
    }

    @Test
    void approve_isAuditedWithAdminAndTime(@TempDir Path dir) {
        DriverLicenceService s = service(dir);
        DriverLicence l = pending();
        var res = s.approve(admin, l.id);
        assertThat(res.status()).isEqualTo(LicenceStatus.APPROVED);
        assertThat(l.reviewedBy).isEqualTo(admin);
        assertThat(l.reviewedAt).isEqualTo(clock.instant());
        assertThatThrownBy(() -> s.approve(admin, l.id))
                .isInstanceOfSatisfying(ConflictException.class, e -> assertThat(e.getMessage()).contains("already"));
    }

    @Test
    void reject_isAuditedWithTrimmedReason(@TempDir Path dir) {
        DriverLicenceService s = service(dir);
        DriverLicence l = pending();
        var res = s.reject(admin, l.id, "  Fotograf okunmuyor ");
        assertThat(res.status()).isEqualTo(LicenceStatus.REJECTED);
        assertThat(res.rejectReason()).isEqualTo("Fotograf okunmuyor");
        assertThat(l.reviewedBy).isEqualTo(admin);
        assertThat(l.reviewedAt).isEqualTo(clock.instant());
        // PERSONA-FIXES 6.1: LICENCE_DECIDED {userId, decision, reason} in the same transaction, nothing else of the licence
        org.mockito.ArgumentCaptor<Object> c = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(outbox).write(eq("USER"), eq(l.userId.toString()), eq("partner-events"), eq(l.userId.toString()), c.capture());
        var e = (com.waylo.carrentalservice.event.LicenceDecidedEvent) c.getValue();
        assertThat(e.getEventType()).isEqualTo("LICENCE_DECIDED");
        assertThat(e.getDecision()).isEqualTo("REJECTED");
        assertThat(e.getReason()).isEqualTo("Fotograf okunmuyor");
    }

    @Test
    void reject_tooShortReason_writesNoEvent(@TempDir Path dir) {
        DriverLicenceService s = service(dir);
        DriverLicence l = pending();
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> s.reject(admin, l.id, "x"));
        verifyNoInteractions(outbox);
    }

    @Test
    void reject_tooShortReason_isRejected(@TempDir Path dir) {
        DriverLicenceService s = service(dir);
        DriverLicence l = pending();
        assertThatThrownBy(() -> s.reject(admin, l.id, " a "))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
        assertThat(l.status).isEqualTo(LicenceStatus.PENDING);
    }

    @Test
    void approve_unknownId_isNotFound(@TempDir Path dir) {
        DriverLicenceService s = service(dir);
        UUID id = UUID.randomUUID();
        when(licences.findById(id)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> s.approve(admin, id))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getCode()).isEqualTo("DRIVER_LICENCE_NOT_FOUND"));
    }
}
