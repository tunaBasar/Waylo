package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.client.OrgInfo;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.*;
import com.waylo.carrentalservice.dto.CarDtos.AdminDocumentResponse;
import com.waylo.carrentalservice.repository.BranchRepository;
import com.waylo.carrentalservice.repository.CarDocumentRepository;
import com.waylo.carrentalservice.repository.VehicleRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class DocumentServiceAdminTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final CarDocumentRepository documents = mock(CarDocumentRepository.class);
    private final VehicleRepository vehicles = mock(VehicleRepository.class);
    private final BranchRepository branches = mock(BranchRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-02-01T00:00:00Z"), ZoneOffset.UTC);
    private final CarSettings settings = mock(CarSettings.class);
    private final com.waylo.carrentalservice.event.OutboxWriter outbox = mock(com.waylo.carrentalservice.event.OutboxWriter.class);

    @Test
    void approveThenRejectWritesTwoDecisions_theSecondIsARevocationWithTheReason(@TempDir Path dir) {
        CarDocument d = new CarDocument();
        d.id = UUID.randomUUID();
        d.organizationId = UUID.randomUUID();
        d.type = DocumentType.RENTAL_AUTHORIZATION;
        d.status = DocumentStatus.PENDING;
        when(documents.findById(d.id)).thenReturn(java.util.Optional.of(d));
        when(documents.save(any(CarDocument.class))).thenAnswer(i -> i.getArgument(0));
        DocumentService svc = service(dir);

        svc.approve(UUID.randomUUID(), d.id);
        svc.reject(UUID.randomUUID(), d.id, " Süresi dolmuş ");

        org.mockito.ArgumentCaptor<Object> c = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(outbox, times(2)).write(eq("ORGANIZATION"), eq(d.organizationId.toString()), eq("partner-events"), any(), c.capture());
        var approved = (com.waylo.carrentalservice.event.PartnerDecisionEvent) c.getAllValues().get(0);
        var revoked = (com.waylo.carrentalservice.event.PartnerDecisionEvent) c.getAllValues().get(1);
        assertThat(approved.getDecision()).isEqualTo("APPROVED");
        assertThat(approved.getSubjectName()).isEqualTo("Araç kiralama yetki belgesi");
        assertThat(revoked.getDecision()).isEqualTo("REJECTED");
        assertThat(revoked.getRevoked()).isTrue();
        assertThat(revoked.getReason()).isEqualTo("Süresi dolmuş");
    }

    private DocumentService service(Path dir) {
        return new DocumentService(auth, documents, vehicles, branches, clock, settings, dir.toString(), outbox);
    }

    @Test
    void adminList_enrichesWithOrgInfo(@TempDir Path dir) throws Exception {
        DocumentService svc = service(dir);
        UUID orgId = UUID.randomUUID();
        UUID docId = UUID.randomUUID();

        when(settings.individualPartnersEnabled()).thenReturn(false);
        when(auth.lookup(org.mockito.ArgumentMatchers.any())).thenReturn(new com.waylo.carrentalservice.client.OrgLookup<>(java.util.Map.of(orgId, new OrgInfo(orgId, "AcmeRent", "ACTIVE", "CAR_RENTAL", "COMPANY")), java.util.Set.of()));

        CarDocument d = new CarDocument();
        d.id = docId;
        d.organizationId = orgId;
        d.vehicleId = null;
        d.type = DocumentType.RENTAL_AUTHORIZATION;
        d.documentNumber = "YB-1";
        d.validUntil = LocalDate.of(2028, 1, 1);
        d.status = DocumentStatus.PENDING;
        d.uploadedBy = orgId;
        d.createdAt = Instant.parse("2027-01-15T10:00:00Z");
        d.updatedAt = Instant.parse("2027-01-15T10:00:00Z");

        when(documents.findAllByOrderByCreatedAtDesc()).thenReturn(List.of(d));

        List<AdminDocumentResponse> result = svc.adminList(null);

        assertThat(result).hasSize(1);
        AdminDocumentResponse r = result.get(0);
        assertThat(r.organizationName()).isEqualTo("AcmeRent");
        assertThat(r.legalType()).isEqualTo("COMPANY");
        assertThat(r.vehicleLabel()).isNull();
    }

    @Test
    void adminList_enrichesWithVehicleLabel(@TempDir Path dir) throws Exception {
        DocumentService svc = service(dir);
        UUID orgId = UUID.randomUUID();
        UUID vid = UUID.randomUUID();
        UUID docId = UUID.randomUUID();

        when(settings.individualPartnersEnabled()).thenReturn(false);
        when(auth.lookup(org.mockito.ArgumentMatchers.any())).thenReturn(new com.waylo.carrentalservice.client.OrgLookup<>(java.util.Map.of(orgId, new OrgInfo(orgId, "AcmeRent", "ACTIVE", "CAR_RENTAL", "COMPANY")), java.util.Set.of()));

        CarDocument d = new CarDocument();
        d.id = docId;
        d.organizationId = orgId;
        d.vehicleId = vid;
        d.type = DocumentType.VEHICLE_REGISTRATION;
        d.documentNumber = "RUH-1";
        d.validUntil = LocalDate.of(2028, 6, 1);
        d.status = DocumentStatus.PENDING;
        d.uploadedBy = orgId;
        d.createdAt = Instant.parse("2027-01-20T12:00:00Z");
        d.updatedAt = Instant.parse("2027-01-20T12:00:00Z");

        Vehicle v = new Vehicle();
        v.id = vid;
        v.plateNumber = "34WYL10";
        v.brand = "Toyota";
        v.model = "Corolla";

        when(documents.findAllByOrderByCreatedAtDesc()).thenReturn(List.of(d));
        when(vehicles.findAllById(org.mockito.ArgumentMatchers.any())).thenReturn(List.of(v));

        List<AdminDocumentResponse> result = svc.adminList(null);

        assertThat(result).hasSize(1);
        assertThat(result.get(0).vehicleLabel()).isEqualTo("34WYL10 Toyota Corolla");
        assertThat(result.get(0).organizationName()).isEqualTo("AcmeRent");
        // hog 01.01.2027: one auth call and one vehicle query for the whole list, never one per row
        verify(auth, times(1)).lookup(any());
        verify(auth, never()).organization(any());
        verify(vehicles, times(1)).findAllById(any());
        verify(vehicles, never()).findById(any());
    }

    @Test
    void adminList_sortsPendingFirstThenNewest(@TempDir Path dir) throws Exception {
        DocumentService svc = service(dir);
        UUID orgId = UUID.randomUUID();

        when(settings.individualPartnersEnabled()).thenReturn(false);
        when(auth.lookup(org.mockito.ArgumentMatchers.any())).thenReturn(new com.waylo.carrentalservice.client.OrgLookup<>(java.util.Map.of(orgId, new OrgInfo(orgId, "AcmeRent", "ACTIVE", "CAR_RENTAL", "COMPANY")), java.util.Set.of()));

        CarDocument approved = new CarDocument();
        approved.id = UUID.randomUUID();
        approved.organizationId = orgId;
        approved.vehicleId = null;
        approved.type = DocumentType.TAX_CERTIFICATE;
        approved.status = DocumentStatus.APPROVED;
        approved.uploadedBy = orgId;
        approved.createdAt = Instant.parse("2027-02-01T00:00:00Z");

        CarDocument pendingOld = new CarDocument();
        pendingOld.id = UUID.randomUUID();
        pendingOld.organizationId = orgId;
        pendingOld.vehicleId = null;
        pendingOld.type = DocumentType.RENTAL_AUTHORIZATION;
        pendingOld.status = DocumentStatus.PENDING;
        pendingOld.uploadedBy = orgId;
        pendingOld.createdAt = Instant.parse("2027-01-01T00:00:00Z");

        CarDocument pendingNew = new CarDocument();
        pendingNew.id = UUID.randomUUID();
        pendingNew.organizationId = orgId;
        pendingNew.vehicleId = null;
        pendingNew.type = DocumentType.IDENTITY_DOCUMENT;
        pendingNew.status = DocumentStatus.PENDING;
        pendingNew.uploadedBy = orgId;
        pendingNew.createdAt = Instant.parse("2027-02-01T12:00:00Z");

        when(documents.findAllByOrderByCreatedAtDesc()).thenReturn(List.of(approved, pendingOld, pendingNew));

        List<AdminDocumentResponse> result = svc.adminList(null);

        assertThat(result).hasSize(3);
        assertThat(result.get(0).status()).isEqualTo(DocumentStatus.PENDING);
        assertThat(result.get(1).status()).isEqualTo(DocumentStatus.PENDING);
        assertThat(result.get(2).status()).isEqualTo(DocumentStatus.APPROVED);
    }

    @Test
    void adminList_statusFilter(@TempDir Path dir) throws Exception {
        DocumentService svc = service(dir);
        UUID orgId = UUID.randomUUID();

        when(settings.individualPartnersEnabled()).thenReturn(false);
        when(auth.lookup(org.mockito.ArgumentMatchers.any())).thenReturn(new com.waylo.carrentalservice.client.OrgLookup<>(java.util.Map.of(orgId, new OrgInfo(orgId, "Acme", "ACTIVE", "CAR_RENTAL", "COMPANY")), java.util.Set.of()));

        CarDocument pending = new CarDocument();
        pending.id = UUID.randomUUID();
        pending.organizationId = orgId;
        pending.vehicleId = null;
        pending.type = DocumentType.RENTAL_AUTHORIZATION;
        pending.status = DocumentStatus.PENDING;
        pending.uploadedBy = orgId;
        pending.createdAt = Instant.parse("2027-01-15T10:00:00Z");

        when(documents.findByStatusOrderByCreatedAt(DocumentStatus.PENDING)).thenReturn(List.of(pending));

        List<AdminDocumentResponse> result = svc.adminList(DocumentStatus.PENDING);

        assertThat(result).hasSize(1);
        assertThat(result.get(0).status()).isEqualTo(DocumentStatus.PENDING);
    }

    @Test
    void adminList_orgLookupFails_returnsNullOrg(@TempDir Path dir) throws Exception {
        DocumentService svc = service(dir);
        UUID orgId = UUID.randomUUID();

        when(settings.individualPartnersEnabled()).thenReturn(false);
        when(auth.lookup(org.mockito.ArgumentMatchers.any())).thenReturn(new com.waylo.carrentalservice.client.OrgLookup<>(java.util.Map.of(), java.util.Set.of())); // auth down: nothing found, nothing gone

        CarDocument d = new CarDocument();
        d.id = UUID.randomUUID();
        d.organizationId = orgId;
        d.vehicleId = null;
        d.type = DocumentType.RENTAL_AUTHORIZATION;
        d.status = DocumentStatus.PENDING;
        d.uploadedBy = orgId;
        d.createdAt = Instant.parse("2027-01-15T10:00:00Z");

        when(documents.findAllByOrderByCreatedAtDesc()).thenReturn(List.of(d));

        List<AdminDocumentResponse> result = svc.adminList(null);

        assertThat(result).hasSize(1);
        assertThat(result.get(0).organizationName()).isNull();
    }
}
