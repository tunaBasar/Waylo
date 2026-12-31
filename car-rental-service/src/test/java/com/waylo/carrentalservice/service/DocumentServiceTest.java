package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.client.OrgInfo;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.CarDocument;
import com.waylo.carrentalservice.domain.DocumentStatus;
import com.waylo.carrentalservice.domain.DocumentType;
import com.waylo.carrentalservice.exception.ApiException;
import com.waylo.carrentalservice.exception.ForbiddenException;
import com.waylo.carrentalservice.repository.BranchRepository;
import com.waylo.carrentalservice.repository.CarDocumentRepository;
import com.waylo.carrentalservice.repository.VehicleRepository;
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
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class DocumentServiceTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final CarDocumentRepository documents = mock(CarDocumentRepository.class);
    private final VehicleRepository vehicles = mock(VehicleRepository.class);
    private final BranchRepository branches = mock(BranchRepository.class);
    private final CarSettings settings = mock(CarSettings.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-02-01T00:00:00Z"), ZoneOffset.UTC);
    private final UUID user = UUID.randomUUID();
    private final UUID orgId = UUID.randomUUID();

    private DocumentService service(Path dir) {
        when(auth.requireFleetManager(user, orgId))
                .thenReturn(new OrgInfo(orgId, "Acme", "ACTIVE", "CAR_RENTAL", "COMPANY"));
        when(documents.save(any(CarDocument.class))).thenAnswer(i -> i.getArgument(0));
        when(settings.individualPartnersEnabled()).thenReturn(false);
        return new DocumentService(auth, documents, vehicles, branches, clock, settings, dir.toString(),
                org.mockito.Mockito.mock(com.waylo.carrentalservice.event.OutboxWriter.class));
    }

    @Test
    void upload_validPdf_isStoredPendingUnderRandomKey(@TempDir Path dir) throws Exception {
        DocumentService service = service(dir);
        MockMultipartFile file = new MockMultipartFile("file", "../yetki.pdf", "text/plain", "%PDF-1.4 body".getBytes());

        var res = service.upload(user, orgId, file, DocumentType.RENTAL_AUTHORIZATION, "YB-1", LocalDate.of(2028, 1, 1), null);

        assertThat(res.status()).isEqualTo(DocumentStatus.PENDING);
        assertThat(res.contentType()).isEqualTo("application/pdf");
        assertThat(res.fileName()).isEqualTo("yetki.pdf");
        try (var files = Files.list(dir)) {
            assertThat(files.toList()).hasSize(1);
        }
    }

    @Test
    void upload_wrongMagicBytes_isRejectedAndNothingStored(@TempDir Path dir) throws Exception {
        DocumentService service = service(dir);
        MockMultipartFile file = new MockMultipartFile("file", "x.pdf", "application/pdf", "<html></html>".getBytes());

        assertThatThrownBy(() -> service.upload(user, orgId, file, DocumentType.TAX_CERTIFICATE, "1", null, null))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE));
        try (var files = Files.list(dir)) {
            assertThat(files.toList()).isEmpty();
        }
    }

    @Test
    void upload_over10MB_is413(@TempDir Path dir) {
        DocumentService service = service(dir);
        byte[] big = new byte[10 * 1024 * 1024 + 1];
        big[0] = '%';
        big[1] = 'P';
        big[2] = 'D';
        big[3] = 'F';
        MockMultipartFile file = new MockMultipartFile("file", "big.pdf", "application/pdf", big);

        assertThatThrownBy(() -> service.upload(user, orgId, file, DocumentType.TAX_CERTIFICATE, "1", null, null))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE));
    }

    @Test
    void upload_vehicleDocumentWithoutVehicle_is422(@TempDir Path dir) {
        DocumentService service = service(dir);
        MockMultipartFile file = new MockMultipartFile("file", "r.pdf", "application/pdf", "%PDF-1".getBytes());
        assertThatThrownBy(() -> service.upload(user, orgId, file, DocumentType.VEHICLE_REGISTRATION, "1",
                LocalDate.of(2028, 1, 1), null)).extracting("ruleCode").isEqualTo("INVALID_DOCUMENT");
    }

    @Test
    void upload_identityDocumentForCompany_isNotAllowed(@TempDir Path dir) {
        DocumentService service = service(dir);
        MockMultipartFile file = new MockMultipartFile("file", "r.pdf", "application/pdf", "%PDF-1".getBytes());
        assertThatThrownBy(() -> service.upload(user, orgId, file, DocumentType.IDENTITY_DOCUMENT, "1",
                LocalDate.of(2028, 1, 1), null)).extracting("ruleCode").isEqualTo("DOCUMENT_TYPE_NOT_ALLOWED");
    }

    @Test
    void upload_taxCertificateWithInvalidNumber_is400_validOneIsStoredWithoutSpaces(@TempDir Path dir) {
        DocumentService service = service(dir);
        MockMultipartFile file = new MockMultipartFile("file", "v.pdf", "application/pdf", "%PDF-1".getBytes());
        for (String bad : new String[] {"1234567891", "1", "VKN-1", "01234567890"}) {
            assertThatThrownBy(() -> service.upload(user, orgId, file, DocumentType.TAX_CERTIFICATE, bad, null, null))
                    .isInstanceOfSatisfying(ApiException.class, e -> {
                        assertThat(e.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                        assertThat(e.getMessage()).isEqualTo("Geçerli bir vergi ya da T.C. kimlik numarası girin.");
                    });
        }
        verify(documents, never()).save(any());
        assertThat(service.upload(user, orgId, file, DocumentType.TAX_CERTIFICATE, "123 456 7890", null, null).documentNumber())
                .isEqualTo("1234567890");
        assertThat(service.upload(user, orgId, file, DocumentType.TAX_CERTIFICATE, "10000000146", null, null).documentNumber())
                .isEqualTo("10000000146");
    }

    @Test
    void numberUsage_namesEveryOrganizationOnce_andSurvivesAFailingLookup(@TempDir Path dir) {
        DocumentService service = service(dir);
        UUID other = UUID.randomUUID();
        CarDocument a = doc(orgId, DocumentStatus.APPROVED);
        CarDocument b = doc(orgId, DocumentStatus.PENDING);
        CarDocument c = doc(other, DocumentStatus.REJECTED);
        when(documents.findByTypeAndDocumentNumber(DocumentType.TAX_CERTIFICATE, "1234567890")).thenReturn(java.util.List.of(a, b, c));
        when(auth.organization(orgId)).thenReturn(new OrgInfo(orgId, "Acme", "ACTIVE", "CAR_RENTAL", "COMPANY"));
        when(auth.organization(other)).thenThrow(new RuntimeException("auth down"));

        var usage = service.numberUsage(" 1234567890 ");

        assertThat(usage).containsExactly(new DocumentService.NumberUsage(orgId, "Acme"), new DocumentService.NumberUsage(other, null));
        assertThat(service.numberUsage("")).isEmpty();
    }

    @Test
    void reject_afterApproval_takesTheApprovalBack(@TempDir Path dir) {
        DocumentService service = service(dir);
        CarDocument d = doc(orgId, DocumentStatus.APPROVED);
        UUID admin = UUID.randomUUID();
        when(documents.findById(d.id)).thenReturn(java.util.Optional.of(d));

        var res = service.reject(admin, d.id, " Sahte belge ");

        assertThat(res.status()).isEqualTo(DocumentStatus.REJECTED);
        assertThat(res.rejectReason()).isEqualTo("Sahte belge");
        assertThat(res.reviewedBy()).isEqualTo(admin);
        assertThat(com.waylo.carrentalservice.rules.Sellability.effective(java.util.List.of(d), DocumentType.TAX_CERTIFICATE)).isEmpty();
    }

    private static CarDocument doc(UUID org, DocumentStatus status) {
        CarDocument d = new CarDocument();
        d.id = UUID.randomUUID();
        d.organizationId = org;
        d.type = DocumentType.TAX_CERTIFICATE;
        d.documentNumber = "1234567890";
        d.status = status;
        d.createdAt = Instant.parse("2027-01-01T00:00:00Z");
        return d;
    }

    @Test
    void upload_withoutFleetManage_isDenied(@TempDir Path dir) {
        when(auth.requireFleetManager(user, orgId)).thenThrow(new ForbiddenException("denied"));
        DocumentService service = new DocumentService(auth, documents, vehicles, branches, clock, settings, dir.toString(),
                org.mockito.Mockito.mock(com.waylo.carrentalservice.event.OutboxWriter.class));
        MockMultipartFile file = new MockMultipartFile("file", "r.pdf", "application/pdf", "%PDF-1".getBytes());
        assertThatThrownBy(() -> service.upload(user, orgId, file, DocumentType.TAX_CERTIFICATE, "1", null, null))
                .isInstanceOf(ForbiddenException.class);
        verify(documents, never()).save(any());
    }
}
