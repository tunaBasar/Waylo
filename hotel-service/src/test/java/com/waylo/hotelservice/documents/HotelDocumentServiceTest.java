package com.waylo.hotelservice.documents;

import com.waylo.hotelservice.client.AuthAccessClient;
import com.waylo.hotelservice.client.OrgInfo;
import com.waylo.hotelservice.documents.HotelDocumentDtos.AdminDocumentView;
import com.waylo.hotelservice.documents.HotelDocumentDtos.DocumentView;
import com.waylo.hotelservice.documents.HotelDocumentDtos.RequirementView;
import com.waylo.hotelservice.documents.HotelDocumentDtos.StatusView;
import com.waylo.hotelservice.documents.HotelDocumentDtos.StoredFile;
import com.waylo.hotelservice.domain.Hotel;
import com.waylo.hotelservice.domain.PublicationStatus;
import com.waylo.hotelservice.exception.ConflictException;
import com.waylo.hotelservice.exception.PublicationException;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.repository.HotelRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockMultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import org.mockito.ArgumentCaptor;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class HotelDocumentServiceTest {

    static final byte[] PDF = {0x25, 0x50, 0x44, 0x46, 0x2D, 0x31};
    static final Instant NOW = Instant.parse("2026-12-03T12:00:00Z");

    @TempDir Path dir;

    HotelDocumentRepository documents = mock(HotelDocumentRepository.class);
    HotelRepository hotels = mock(HotelRepository.class);
    AuthAccessClient auth = mock(AuthAccessClient.class);
    Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    HotelDocumentService service;

    UUID org = UUID.randomUUID();
    UUID user = UUID.randomUUID();
    UUID admin = UUID.randomUUID();
    Hotel hotel;
    final List<HotelDocument> saved = new ArrayList<>();
    final com.waylo.hotelservice.event.OutboxWriter outbox = mock(com.waylo.hotelservice.event.OutboxWriter.class);

    /** PERSONA-FIXES 6.1: the one decision event written by the call under test. */
    private com.waylo.hotelservice.event.PartnerDecisionEvent writtenDecision() {
        ArgumentCaptor<Object> c = ArgumentCaptor.forClass(Object.class);
        verify(outbox, times(1)).write(eq("ORGANIZATION"), any(), eq("partner-events"), any(), c.capture());
        return (com.waylo.hotelservice.event.PartnerDecisionEvent) c.getValue();
    }

    @BeforeEach
    void setUp() {
        service = new HotelDocumentService(documents, hotels, auth, new HotelDocumentRequirements(documents, clock), clock,
                dir.toString(), outbox);
        hotel = hotel(org, "Grand", PublicationStatus.DRAFT);
        when(hotels.findById(hotel.getId())).thenReturn(Optional.of(hotel));
        when(documents.saveAndFlush(any(HotelDocument.class))).thenAnswer(i -> {
            HotelDocument d = i.getArgument(0);
            d.createdAt = NOW;
            saved.add(d);
            return d;
        });
    }

    private Hotel hotel(UUID organization, String name, PublicationStatus status) {
        Hotel h = new Hotel();
        h.setId(UUID.randomUUID());
        h.setOrganizationId(organization);
        h.setName(name);
        h.setCity("Antalya");
        h.setPublicationStatus(status);
        return h;
    }

    private MockMultipartFile file(byte[] content) {
        return new MockMultipartFile("file", "belge.pdf", "text/plain", content);
    }

    private HotelDocument row(HotelDocumentType type, UUID hotelId, HotelDocumentStatus status, LocalDate validUntil) {
        HotelDocument d = new HotelDocument();
        d.id = UUID.randomUUID();
        d.organizationId = org;
        d.hotelId = hotelId;
        d.type = type;
        d.documentNumber = "N-1";
        d.status = status;
        d.validUntil = validUntil;
        d.fileName = "f.pdf";
        d.contentType = "application/pdf";
        d.sizeBytes = 6;
        d.storageKey = UUID.randomUUID().toString();
        d.uploadedBy = user;
        d.createdAt = NOW;
        return d;
    }

    // ---- upload validation

    @Test
    void uploadTourismCertificate_storesFileAndPendingRow() throws IOException {
        DocumentView v = service.upload(user, org, file(PDF), "TOURISM_CERTIFICATE", " 2026-123 ", null, hotel.getId());

        assertThat(v.status()).isEqualTo(HotelDocumentStatus.PENDING);
        assertThat(v.type()).isEqualTo(HotelDocumentType.TOURISM_CERTIFICATE);
        assertThat(v.hotelName()).isEqualTo("Grand");
        assertThat(v.documentNumber()).isEqualTo("2026-123");
        assertThat(v.contentType()).isEqualTo("application/pdf");
        HotelDocument d = saved.get(0);
        assertThat(d.organizationId).isEqualTo(org);
        assertThat(d.uploadedBy).isEqualTo(user);
        assertThat(d.storageKey).isNotEqualTo("belge.pdf").hasSize(36);
        assertThat(Files.readAllBytes(dir.resolve(d.storageKey))).isEqualTo(PDF);
    }

    @Test
    void uploadTaxCertificate_isOrganizationLevelWithOptionalValidUntil() {
        DocumentView v = service.upload(user, org, file(PDF), "TAX_CERTIFICATE", "1234567890", LocalDate.of(2027, 1, 1), null);
        assertThat(v.hotelId()).isNull();
        assertThat(v.hotelName()).isNull();
        assertThat(v.validUntil()).isEqualTo(LocalDate.of(2027, 1, 1));
    }

    @Test
    void uploadStoresTheDetectedTypeNotTheClientContentType() {
        MockMultipartFile png = new MockMultipartFile("file", "x.pdf", "application/pdf", new byte[] {(byte) 0x89, 0x50, 0x4E, 0x47, 1});
        assertThat(service.upload(user, org, png, "TAX_CERTIFICATE", "1234567890", null, null).contentType()).isEqualTo("image/png");
    }

    @Test
    void emptyFile_400EmptyFile() {
        assertThatThrownBy(() -> service.upload(user, org, file(new byte[0]), "TAX_CERTIFICATE", "1", null, null))
                .isInstanceOfSatisfying(PublicationException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(400);
                    assertThat(e.getCode()).isEqualTo("EMPTY_FILE");
                });
        assertThatThrownBy(() -> service.upload(user, org, null, "TAX_CERTIFICATE", "1", null, null))
                .isInstanceOfSatisfying(PublicationException.class, e -> assertThat(e.getCode()).isEqualTo("EMPTY_FILE"));
    }

    @Test
    void tooLarge_413FileTooLarge() {
        byte[] big = new byte[(int) HotelDocumentFiles.MAX_BYTES + 1];
        big[0] = 0x25;
        assertThatThrownBy(() -> service.upload(user, org, file(big), "TAX_CERTIFICATE", "1", null, null))
                .isInstanceOfSatisfying(PublicationException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(413);
                    assertThat(e.getCode()).isEqualTo("FILE_TOO_LARGE");
                });
    }

    @Test
    void wrongMagicBytes_415UnsupportedFileType_andNothingIsWritten() throws IOException {
        assertThatThrownBy(() -> service.upload(user, org, file("<html>".getBytes()), "TAX_CERTIFICATE", "1", null, null))
                .isInstanceOfSatisfying(PublicationException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(415);
                    assertThat(e.getCode()).isEqualTo("UNSUPPORTED_FILE_TYPE");
                });
        verify(documents, never()).saveAndFlush(any());
        try (var files = Files.list(dir)) {
            assertThat(files.count()).isZero();
        }
    }

    @Test
    void documentNumberRequired_trimmedAtMost100() {
        for (String bad : new String[] {null, "", "   ", "x".repeat(101)}) {
            assertThatThrownBy(() -> service.upload(user, org, file(PDF), "TOURISM_CERTIFICATE", bad, null, hotel.getId()))
                    .isInstanceOfSatisfying(PublicationException.class, e -> {
                        assertThat(e.getStatus()).isEqualTo(400);
                        assertThat(e.getCode()).isEqualTo("INVALID_DOCUMENT");
                    });
        }
        assertThat(service.upload(user, org, file(PDF), "TOURISM_CERTIFICATE", "x".repeat(100), null, hotel.getId())).isNotNull();
    }

    @Test
    void taxCertificateNumber_mustBeAValidVknOrTckn_storedWithoutSpaces() {
        for (String bad : new String[] {"1234567891", "VKN-1", "123456789", "12345678901", "01234567890"}) {
            assertThatThrownBy(() -> service.upload(user, org, file(PDF), "TAX_CERTIFICATE", bad, null, null))
                    .isInstanceOfSatisfying(PublicationException.class, e -> {
                        assertThat(e.getStatus()).isEqualTo(400);
                        assertThat(e.getCode()).isEqualTo("INVALID_TAX_NUMBER");
                        assertThat(e.getMessage()).isEqualTo("Geçerli bir vergi ya da T.C. kimlik numarası girin.");
                    });
        }
        verify(documents, never()).saveAndFlush(any());
        assertThat(service.upload(user, org, file(PDF), "TAX_CERTIFICATE", " 123 456 7890 ", null, null).documentNumber())
                .isEqualTo("1234567890");
        assertThat(service.upload(user, org, file(PDF), "TAX_CERTIFICATE", "10000000146", null, null).documentNumber())
                .isEqualTo("10000000146");
    }

    @Test
    void numberUsage_listsEveryOrganizationWithThatTaxNumberOnce() {
        UUID other = UUID.randomUUID();
        HotelDocument a = row(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.APPROVED, null);
        HotelDocument b = row(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.PENDING, null);
        HotelDocument c = row(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.REJECTED, null);
        c.organizationId = other;
        when(documents.findByTypeAndDocumentNumber(HotelDocumentType.TAX_CERTIFICATE, "1234567890"))
                .thenReturn(List.of(a, b, c));
        when(auth.organization(other)).thenThrow(new RuntimeException("auth down"));

        List<HotelDocumentDtos.NumberUsage> usage = service.numberUsage(" 1234567890 ");

        assertThat(usage).extracting(HotelDocumentDtos.NumberUsage::organizationId).containsExactly(org, other);
        assertThat(usage.get(1).organizationName()).isNull();
        assertThat(service.numberUsage("  ")).isEmpty();
    }

    @Test
    void unknownOrMissingType_400InvalidDocument() {
        for (String bad : new String[] {null, "", "PASSPORT"}) {
            assertThatThrownBy(() -> service.upload(user, org, file(PDF), bad, "1", null, null))
                    .isInstanceOfSatisfying(PublicationException.class, e -> assertThat(e.getCode()).isEqualTo("INVALID_DOCUMENT"));
        }
    }

    @Test
    void hotelIdRules_requiredForTourism_forbiddenForTax() {
        assertThatThrownBy(() -> service.upload(user, org, file(PDF), "TOURISM_CERTIFICATE", "1", null, null))
                .isInstanceOfSatisfying(PublicationException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(400);
                    assertThat(e.getCode()).isEqualTo("INVALID_DOCUMENT");
                });
        assertThatThrownBy(() -> service.upload(user, org, file(PDF), "TAX_CERTIFICATE", "1", null, hotel.getId()))
                .isInstanceOfSatisfying(PublicationException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(400);
                    assertThat(e.getCode()).isEqualTo("INVALID_DOCUMENT");
                });
    }

    @Test
    void foreignOrUnknownHotel_404() {
        Hotel foreign = hotel(UUID.randomUUID(), "Other", PublicationStatus.DRAFT);
        when(hotels.findById(foreign.getId())).thenReturn(Optional.of(foreign));
        assertThatThrownBy(() -> service.upload(user, org, file(PDF), "TOURISM_CERTIFICATE", "1", null, foreign.getId()))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.upload(user, org, file(PDF), "TOURISM_CERTIFICATE", "1", null, UUID.randomUUID()))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(documents, never()).saveAndFlush(any());
    }

    @Test
    void uploadingAgainAddsAnotherRow() {
        service.upload(user, org, file(PDF), "TAX_CERTIFICATE", "1234567890", null, null);
        service.upload(user, org, file(PDF), "TAX_CERTIFICATE", "10000000146", null, null);
        assertThat(saved).hasSize(2);
        assertThat(saved.get(0).storageKey).isNotEqualTo(saved.get(1).storageKey);
    }

    @Test
    void storageFailure_503StorageUnavailable() throws IOException {
        Path blocker = Files.createFile(dir.resolve("not-a-dir"));
        HotelDocumentService broken = new HotelDocumentService(documents, hotels, auth,
                new HotelDocumentRequirements(documents, clock), clock, blocker.resolve("sub").toString(), outbox);
        assertThatThrownBy(() -> broken.upload(user, org, file(PDF), "TAX_CERTIFICATE", "1234567890", null, null))
                .isInstanceOfSatisfying(PublicationException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(503);
                    assertThat(e.getCode()).isEqualTo("STORAGE_UNAVAILABLE");
                });
        verify(documents, never()).saveAndFlush(any());
    }

    // ---- files

    @Test
    void partnerFile_readsBytesOfOwnOrganizationOnly() throws IOException {
        HotelDocument d = row(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.PENDING, null);
        Files.write(dir.resolve(d.storageKey), PDF);
        when(documents.findByIdAndOrganizationId(d.id, org)).thenReturn(Optional.of(d));

        StoredFile f = service.partnerFile(org, d.id);
        assertThat(f.content()).isEqualTo(PDF);
        assertThat(f.contentType()).isEqualTo("application/pdf");
        assertThatThrownBy(() -> service.partnerFile(UUID.randomUUID(), d.id)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void adminFile_missingRowOrMissingFile_404() {
        HotelDocument d = row(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.PENDING, null);
        when(documents.findById(d.id)).thenReturn(Optional.of(d));
        assertThatThrownBy(() -> service.adminFile(d.id)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.adminFile(UUID.randomUUID())).isInstanceOf(ResourceNotFoundException.class);
    }

    // ---- status

    @Test
    void status_organizationWithoutHotels_onlyTaxEntry() {
        when(hotels.findByOrganizationId(org)).thenReturn(List.of());
        when(documents.findByOrganizationIdOrderByCreatedAtDesc(org)).thenReturn(List.of());

        StatusView s = service.status(org);

        assertThat(s.complete()).isFalse();
        assertThat(s.requirements()).hasSize(1);
        assertThat(s.requirements().get(0).type()).isEqualTo(HotelDocumentType.TAX_CERTIFICATE);
        assertThat(s.requirements().get(0).state()).isEqualTo(RequirementState.MISSING);
    }

    @Test
    void status_oneEntryPerNonArchivedHotel_completeOnlyWhenEveryEntryIsApproved() {
        Hotel b = hotel(org, "Beta", PublicationStatus.PUBLISHED);
        Hotel archived = hotel(org, "Old", PublicationStatus.ARCHIVED);
        when(hotels.findByOrganizationId(org)).thenReturn(List.of(b, hotel, archived));
        HotelDocument tax = row(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.APPROVED, null);
        HotelDocument grand = row(HotelDocumentType.TOURISM_CERTIFICATE, hotel.getId(), HotelDocumentStatus.APPROVED, null);
        when(documents.findByOrganizationIdOrderByCreatedAtDesc(org)).thenReturn(List.of(tax, grand));

        StatusView s = service.status(org);

        assertThat(s.requirements()).extracting(RequirementView::hotelName).containsExactly(null, "Beta", "Grand");
        assertThat(s.requirements()).extracting(RequirementView::state)
                .containsExactly(RequirementState.APPROVED, RequirementState.MISSING, RequirementState.APPROVED);
        assertThat(s.requirements().get(2).documentId()).isEqualTo(grand.id);
        assertThat(s.complete()).isFalse();

        HotelDocument beta = row(HotelDocumentType.TOURISM_CERTIFICATE, b.getId(), HotelDocumentStatus.APPROVED, null);
        when(documents.findByOrganizationIdOrderByCreatedAtDesc(org)).thenReturn(List.of(tax, grand, beta));
        assertThat(service.status(org).complete()).isTrue();
    }

    @Test
    void status_carriesPendingExpiredAndRejectedWithReason() {
        Hotel b = hotel(org, "Beta", PublicationStatus.DRAFT);
        Hotel c = hotel(org, "Gamma", PublicationStatus.DRAFT);
        when(hotels.findByOrganizationId(org)).thenReturn(List.of(hotel, b, c));
        HotelDocument tax = row(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.PENDING, null);
        // today in Istanbul is 2026-12-03, so an end date of 12-02 is expired
        HotelDocument expired = row(HotelDocumentType.TOURISM_CERTIFICATE, hotel.getId(), HotelDocumentStatus.APPROVED, LocalDate.of(2026, 12, 2));
        HotelDocument rejected = row(HotelDocumentType.TOURISM_CERTIFICATE, c.getId(), HotelDocumentStatus.REJECTED, null);
        rejected.rejectReason = "Okunmuyor";
        when(documents.findByOrganizationIdOrderByCreatedAtDesc(org)).thenReturn(List.of(tax, expired, rejected));

        List<RequirementView> r = service.status(org).requirements();

        assertThat(r).extracting(RequirementView::state).containsExactly(RequirementState.PENDING, RequirementState.MISSING,
                RequirementState.REJECTED, RequirementState.EXPIRED);
        assertThat(r.get(2).rejectReason()).isEqualTo("Okunmuyor");
    }

    // ---- public number

    @Test
    void publicNumber_nullWithoutApprovedUnexpiredRow_elseNewestNumber() {
        UUID id = hotel.getId();
        when(documents.findByHotelIdAndTypeAndStatusOrderByCreatedAtDesc(id, HotelDocumentType.TOURISM_CERTIFICATE, HotelDocumentStatus.APPROVED))
                .thenReturn(List.of());
        assertThat(service.publicNumber(id).number()).isNull();

        HotelDocument expiredNewest = row(HotelDocumentType.TOURISM_CERTIFICATE, id, HotelDocumentStatus.APPROVED, LocalDate.of(2026, 12, 2));
        expiredNewest.documentNumber = "EXPIRED";
        HotelDocument valid = row(HotelDocumentType.TOURISM_CERTIFICATE, id, HotelDocumentStatus.APPROVED, null);
        valid.documentNumber = "2026-777";
        when(documents.findByHotelIdAndTypeAndStatusOrderByCreatedAtDesc(id, HotelDocumentType.TOURISM_CERTIFICATE, HotelDocumentStatus.APPROVED))
                .thenReturn(List.of(expiredNewest));
        assertThat(service.publicNumber(id).number()).isNull();
        when(documents.findByHotelIdAndTypeAndStatusOrderByCreatedAtDesc(id, HotelDocumentType.TOURISM_CERTIFICATE, HotelDocumentStatus.APPROVED))
                .thenReturn(List.of(expiredNewest, valid));
        assertThat(service.publicNumber(id).number()).isEqualTo("2026-777");
    }

    // ---- admin

    @Test
    void approve_stampsReviewer_andSecondReviewIs409() {
        HotelDocument d = row(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.PENDING, null);
        when(documents.findById(d.id)).thenReturn(Optional.of(d));

        DocumentView v = service.approve(admin, d.id);

        assertThat(v.status()).isEqualTo(HotelDocumentStatus.APPROVED);
        assertThat(d.reviewedBy).isEqualTo(admin);
        assertThat(d.reviewedAt).isEqualTo(NOW);
        assertThat(d.rejectReason).isNull();
        assertThatThrownBy(() -> service.approve(admin, d.id)).isInstanceOfSatisfying(ConflictException.class,
                e -> assertThat(e.getCode()).isEqualTo("DOCUMENT_ALREADY_REVIEWED"));
        assertThat(d.approvalRevokedAt).isNull();
        var e = writtenDecision();
        assertThat(e.getDecision()).isEqualTo("APPROVED");
        assertThat(e.getSubjectName()).isEqualTo("Vergi levhası");
        assertThat(e.getRevoked()).isNull();
    }

    @Test
    void rejectAfterApproval_takesTheApprovalBack_marksRevocation_andKeepsReason() {
        HotelDocument d = row(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.APPROVED, null);
        when(documents.findById(d.id)).thenReturn(Optional.of(d));

        DocumentView v = service.reject(admin, d.id, "  Sahte belge  ");

        assertThat(v.status()).isEqualTo(HotelDocumentStatus.REJECTED);
        assertThat(d.rejectReason).isEqualTo("Sahte belge");
        assertThat(d.approvalRevokedAt).isEqualTo(NOW);
        assertThat(d.reviewedBy).isEqualTo(admin);
        assertThat(d.reviewedAt).isEqualTo(NOW);
        assertThatThrownBy(() -> service.reject(admin, d.id, "tekrar")).isInstanceOfSatisfying(ConflictException.class,
                e -> assertThat(e.getCode()).isEqualTo("DOCUMENT_ALREADY_REVIEWED"));
        var ev = writtenDecision();
        assertThat(ev.getDecision()).isEqualTo("REJECTED");
        assertThat(ev.getRevoked()).isTrue();
        assertThat(ev.getReason()).isEqualTo("Sahte belge");
    }

    @Test
    void reject_requiresReasonUpTo500_thenStoresTrimmed_andIsFinal() {
        HotelDocument d = row(HotelDocumentType.TOURISM_CERTIFICATE, hotel.getId(), HotelDocumentStatus.PENDING, null);
        when(documents.findById(d.id)).thenReturn(Optional.of(d));

        for (String bad : new String[] {null, "", "  ", "x".repeat(501)}) {
            assertThatThrownBy(() -> service.reject(admin, d.id, bad))
                    .isInstanceOfSatisfying(PublicationException.class, e -> assertThat(e.getStatus()).isEqualTo(400));
        }
        assertThat(d.status).isEqualTo(HotelDocumentStatus.PENDING);

        DocumentView v = service.reject(admin, d.id, "  Okunmuyor  ");
        assertThat(v.status()).isEqualTo(HotelDocumentStatus.REJECTED);
        assertThat(v.rejectReason()).isEqualTo("Okunmuyor");
        assertThat(v.hotelName()).isEqualTo("Grand");
        assertThat(d.approvalRevokedAt).isNull();
        assertThatThrownBy(() -> service.reject(admin, d.id, "tekrar")).isInstanceOf(ConflictException.class);
    }

    @Test
    void review_unknownDocument_404() {
        when(documents.findById(any())).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.approve(admin, UUID.randomUUID())).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void adminList_defaultsToPending_addsOrganizationNameAndHotelCity() {
        HotelDocument tourism = row(HotelDocumentType.TOURISM_CERTIFICATE, hotel.getId(), HotelDocumentStatus.PENDING, null);
        HotelDocument tax = row(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.PENDING, null);
        when(documents.findByStatusOrderByCreatedAtAsc(HotelDocumentStatus.PENDING)).thenReturn(List.of(tax, tourism));
        when(hotels.findAllById(any())).thenReturn(List.of(hotel));
        when(auth.organizations(any())).thenReturn(List.of(new OrgInfo(org, "Grand Turizm")));

        List<AdminDocumentView> list = service.adminList(null);

        assertThat(list).hasSize(2);
        assertThat(list.get(0).organizationName()).isEqualTo("Grand Turizm");
        assertThat(list.get(0).hotelCity()).isNull();
        assertThat(list.get(1).hotelName()).isEqualTo("Grand");
        assertThat(list.get(1).hotelCity()).isEqualTo("Antalya");
        assertThat(list.get(1).organizationId()).isEqualTo(org);
        verify(documents, never()).findByStatusOrderByCreatedAtAsc(HotelDocumentStatus.APPROVED);
        // hog 01.01.2027: one auth call for the whole list, never one per company
        verify(auth, times(1)).organizations(any());
        verify(auth, never()).organization(any());
    }

    @Test
    void adminList_authFailureNeverFailsTheList_andStatusIsValidated() {
        HotelDocument tax = row(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.APPROVED, null);
        when(documents.findByStatusOrderByCreatedAtAsc(HotelDocumentStatus.APPROVED)).thenReturn(List.of(tax));
        doThrow(new IllegalStateException("auth down")).when(auth).organizations(any());

        List<AdminDocumentView> list = service.adminList("approved");

        assertThat(list).hasSize(1);
        assertThat(list.get(0).organizationName()).isNull();
        assertThatThrownBy(() -> service.adminList("NOPE")).isInstanceOfSatisfying(PublicationException.class,
                e -> assertThat(e.getStatus()).isEqualTo(400));
    }

    @Test
    void hotelsWithoutCertificate_listsPublishedWithoutValidApprovedCertificate_sorted() {
        UUID otherOrg = UUID.randomUUID();
        Hotel covered = hotel(org, "Covered", PublicationStatus.PUBLISHED);
        Hotel expired = hotel(org, "Zeta", PublicationStatus.PUBLISHED);
        Hotel none = hotel(org, "Alfa", PublicationStatus.PUBLISHED);
        Hotel other = hotel(otherOrg, "Beta", PublicationStatus.PUBLISHED);
        when(hotels.findByPublicationStatus(PublicationStatus.PUBLISHED)).thenReturn(List.of(covered, expired, none, other));
        when(documents.findByTypeAndStatus(HotelDocumentType.TOURISM_CERTIFICATE, HotelDocumentStatus.APPROVED))
                .thenReturn(List.of(
                        row(HotelDocumentType.TOURISM_CERTIFICATE, covered.getId(), HotelDocumentStatus.APPROVED, LocalDate.parse("2027-01-01")),
                        row(HotelDocumentType.TOURISM_CERTIFICATE, expired.getId(), HotelDocumentStatus.APPROVED, LocalDate.parse("2026-01-01"))));
        when(auth.organization(org)).thenReturn(new OrgInfo(org, "Zirve Turizm"));
        doThrow(new IllegalStateException("auth down")).when(auth).organization(otherOrg);

        List<HotelDocumentDtos.HotelWithoutCertificate> list = service.hotelsWithoutCertificate();

        assertThat(list).extracting(HotelDocumentDtos.HotelWithoutCertificate::name).containsExactly("Alfa", "Zeta", "Beta");
        assertThat(list.get(0).organizationName()).isEqualTo("Zirve Turizm");
        assertThat(list.get(2).organizationName()).isNull();
        assertThat(list).extracting(HotelDocumentDtos.HotelWithoutCertificate::state)
                .containsExactly("MISSING", "EXPIRED", "MISSING");
    }

    @Test
    void upload_savesAllMetadata() {
        service.upload(user, org, new MockMultipartFile("file", "..\\..\\evil.pdf", "x/y", PDF), "TAX_CERTIFICATE", "1234567890", null, null);
        ArgumentCaptor<HotelDocument> c = ArgumentCaptor.forClass(HotelDocument.class);
        verify(documents).saveAndFlush(c.capture());
        assertThat(c.getValue().fileName).isEqualTo("evil.pdf");
        assertThat(c.getValue().sizeBytes).isEqualTo(PDF.length);
        assertThat(c.getValue().id).isNotNull();
    }
}
