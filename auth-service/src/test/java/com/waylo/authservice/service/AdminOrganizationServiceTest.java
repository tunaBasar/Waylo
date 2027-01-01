package com.waylo.authservice.service;

import com.waylo.authservice.domain.Organization;
import com.waylo.authservice.domain.OrganizationStatus;
import com.waylo.authservice.dto.OrganizationResponse;
import com.waylo.authservice.repository.OrganizationRepository;
import com.waylo.authservice.repository.RoleAssignmentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AdminOrganizationServiceTest {

    private static final UUID ORG_ID = UUID.randomUUID();
    private static final UUID ADMIN_ID = UUID.randomUUID();
    private static final String ORG_NAME = "Test Corp";

    @Mock
    private OrganizationRepository organizationRepository;

    @Mock
    private RoleAssignmentRepository roleAssignmentRepository;

    @Mock
    private com.waylo.authservice.event.OutboxWriter outbox;

    @InjectMocks
    private AdminOrganizationService adminOrganizationService;

    private Organization pendingOrg;
    private Organization activeOrg;
    private Organization archivedOrg;

    @BeforeEach
    void setUp() {
        pendingOrg = new Organization(ORG_NAME);
        pendingOrg.setStatus(OrganizationStatus.PENDING);

        activeOrg = new Organization(ORG_NAME + " Active");
        activeOrg.setStatus(OrganizationStatus.ACTIVE);

        archivedOrg = new Organization(ORG_NAME + " Archived");
        archivedOrg.setStatus(OrganizationStatus.ARCHIVED);
    }

    @Test
    void approve_pendingOrg_success() {
        // Arrange
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(pendingOrg));
        when(organizationRepository.save(any(Organization.class))).thenReturn(pendingOrg);

        // Act
        assertDoesNotThrow(() -> adminOrganizationService.approve(ORG_ID, ADMIN_ID));

        // Assert
        assertEquals(OrganizationStatus.ACTIVE, pendingOrg.getStatus());
        verify(organizationRepository).save(pendingOrg);
        // PERSONA-FIXES 6.1: one outbox row in the same transaction, "Başvurunuz onaylandı"
        org.mockito.ArgumentCaptor<Object> ev = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(outbox).write(eq("ORGANIZATION"), eq(ORG_ID.toString()), eq("partner-events"), eq(ORG_ID.toString()), ev.capture());
        var e = (com.waylo.authservice.event.PartnerDecisionEvent) ev.getValue();
        assertEquals("APPROVED", e.getDecision());
        assertEquals("ORGANIZATION", e.getSubjectType());
    }

    @Test
    void returnAndSuspend_writeTheirDecisionWithTheReason_refusedCallsWriteNothing() {
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(activeOrg));
        assertThrows(ResponseStatusException.class, () -> adminOrganizationService.approve(ORG_ID, ADMIN_ID));
        verifyNoInteractions(outbox);

        when(organizationRepository.save(any(Organization.class))).thenReturn(activeOrg);
        adminOrganizationService.suspend(ORG_ID, ADMIN_ID, " Belge süresi doldu ");
        org.mockito.ArgumentCaptor<Object> ev = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(outbox).write(any(), any(), eq("partner-events"), any(), ev.capture());
        var e = (com.waylo.authservice.event.PartnerDecisionEvent) ev.getValue();
        assertEquals("SUSPENDED", e.getDecision());
        assertEquals("Belge süresi doldu", e.getReason());
    }

    @Test
    void approve_activeOrg_throws409() {
        // Arrange
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(activeOrg));

        // Act & Assert
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> adminOrganizationService.approve(ORG_ID, ADMIN_ID));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
        assertEquals("Organization is not pending", ex.getReason());
        verify(organizationRepository, never()).save(any());
    }

    @Test
    void approve_missingOrg_throws404() {
        // Arrange
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.empty());

        // Act & Assert
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> adminOrganizationService.approve(ORG_ID, ADMIN_ID));
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatusCode());
        assertEquals("Organization not found", ex.getReason());
        verify(organizationRepository, never()).save(any());
    }

    @Test
    void suspend_activeOrg_success() {
        // Arrange
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(activeOrg));
        when(organizationRepository.save(any(Organization.class))).thenReturn(activeOrg);

        // Act
        assertDoesNotThrow(() -> adminOrganizationService.suspend(ORG_ID, ADMIN_ID, "Test reason"));

        // Assert
        assertEquals(OrganizationStatus.SUSPENDED, activeOrg.getStatus());
        assertEquals("Test reason", activeOrg.getStatusReason());
        assertEquals(ADMIN_ID, activeOrg.getStatusChangedBy());
        assertNotNull(activeOrg.getStatusChangedAt());
        verify(organizationRepository).save(activeOrg);
    }

    @Test
    void reinstate_suspendedOrg_active_again_activeOrg_409() {
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(activeOrg));
        when(organizationRepository.save(any(Organization.class))).thenReturn(activeOrg);
        assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> adminOrganizationService.reinstate(ORG_ID, ADMIN_ID, "x"));
        adminOrganizationService.suspend(ORG_ID, ADMIN_ID, "Dolandırıcılık şüphesi");
        adminOrganizationService.reinstate(ORG_ID, ADMIN_ID, "İnceleme bitti");
        assertEquals(OrganizationStatus.ACTIVE, activeOrg.getStatus());
        assertEquals("İnceleme bitti", activeOrg.getStatusReason());
    }

    @Test
    void return_submittedApplication_clearsSubmittedAt_andKeepsReason() {
        pendingOrg.setSubmittedAt(java.time.Instant.parse("2026-12-30T10:00:00Z"));
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(pendingOrg));
        when(organizationRepository.save(any(Organization.class))).thenReturn(pendingOrg);

        OrganizationResponse r = adminOrganizationService.returnApplication(ORG_ID, ADMIN_ID, "  Vergi levhası okunmuyor  ");

        assertEquals(OrganizationStatus.PENDING, pendingOrg.getStatus());
        assertNull(pendingOrg.getSubmittedAt());
        assertEquals("Vergi levhası okunmuyor", pendingOrg.getStatusReason());
        assertEquals(ADMIN_ID, pendingOrg.getStatusChangedBy());
        assertNotNull(pendingOrg.getStatusChangedAt());
        assertEquals("Vergi levhası okunmuyor", r.statusReason());
        assertNull(r.submittedAt());
        org.mockito.ArgumentCaptor<Object> ev = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(outbox).write(any(), any(), eq("partner-events"), any(), ev.capture());
        var e = (com.waylo.authservice.event.PartnerDecisionEvent) ev.getValue();
        assertEquals("RETURNED", e.getDecision());
        assertEquals("Vergi levhası okunmuyor", e.getReason());
    }

    @Test
    void return_reasonMustBe3To500Chars() {
        for (String bad : new String[] {null, "", "  ab  ", "x".repeat(501)}) {
            ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                    () -> adminOrganizationService.returnApplication(ORG_ID, ADMIN_ID, bad));
            assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
        }
        verify(organizationRepository, never()).save(any());
    }

    @Test
    void return_onlyForSubmittedPendingApplications() {
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(pendingOrg));
        ResponseStatusException draft = assertThrows(ResponseStatusException.class,
                () -> adminOrganizationService.returnApplication(ORG_ID, ADMIN_ID, "Eksik bilgi"));
        assertEquals(HttpStatus.CONFLICT, draft.getStatusCode());

        activeOrg.setSubmittedAt(java.time.Instant.parse("2026-12-30T10:00:00Z"));
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(activeOrg));
        ResponseStatusException active = assertThrows(ResponseStatusException.class,
                () -> adminOrganizationService.returnApplication(ORG_ID, ADMIN_ID, "Eksik bilgi"));
        assertEquals(HttpStatus.CONFLICT, active.getStatusCode());
        verify(organizationRepository, never()).save(any());
    }

    @Test
    void approve_recordsWhoDecided_andClearsAnOldReason() {
        pendingOrg.recordDecision("Eski neden", UUID.randomUUID(), java.time.Instant.parse("2026-12-01T00:00:00Z"));
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(pendingOrg));
        when(organizationRepository.save(any(Organization.class))).thenReturn(pendingOrg);

        adminOrganizationService.approve(ORG_ID, ADMIN_ID);

        assertNull(pendingOrg.getStatusReason());
        assertEquals(ADMIN_ID, pendingOrg.getStatusChangedBy());
    }

    @Test
    void suspend_archivedOrg_throws409() {
        // Arrange
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(archivedOrg));

        // Act & Assert
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> adminOrganizationService.suspend(ORG_ID, ADMIN_ID, "Test reason"));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
        assertEquals("Organization is not active or pending", ex.getReason());
        verify(organizationRepository, never()).save(any());
    }

    @Test
    void list_defaultsToPending_andReportsTotal() {
        var pageable = org.mockito.ArgumentCaptor.forClass(org.springframework.data.domain.Pageable.class);
        when(organizationRepository.findByStatusAndSubmittedAtIsNotNull(eq(OrganizationStatus.PENDING), pageable.capture()))
                .thenReturn(new org.springframework.data.domain.PageImpl<>(List.of(pendingOrg),
                        org.springframework.data.domain.PageRequest.of(0, 5), 11));
        var result = adminOrganizationService.list(null, 0, 500);
        assertEquals(11, result.getTotalElements());
        assertEquals(1, result.getContent().size());
        assertEquals(100, pageable.getValue().getPageSize());
        verify(organizationRepository, never()).findByStatus(any(OrganizationStatus.class), any(org.springframework.data.domain.Pageable.class));
    }

    @Test
    void list_draftStatus_listsUnsentApplicationsOnly() {
        when(organizationRepository.findByStatusAndSubmittedAtIsNull(eq(OrganizationStatus.PENDING), any(org.springframework.data.domain.Pageable.class)))
                .thenReturn(new org.springframework.data.domain.PageImpl<>(List.of(pendingOrg)));
        assertEquals(1, adminOrganizationService.list("draft", 0, 20).getContent().size());
    }

    @Test
    void list_statusAll_excludesArchive() {
        when(organizationRepository.findByStatusNot(eq(OrganizationStatus.ARCHIVED), any(org.springframework.data.domain.Pageable.class)))
                .thenReturn(new org.springframework.data.domain.PageImpl<>(List.of(pendingOrg, activeOrg)));
        var result = adminOrganizationService.list("all", 0, 20);
        assertEquals(2, result.getContent().size());
        verify(organizationRepository, never()).findAll(any(org.springframework.data.domain.Pageable.class));
        verify(organizationRepository, never()).findByStatus(any(OrganizationStatus.class), any(org.springframework.data.domain.Pageable.class));
    }

    @Test
    void list_explicitStatus_filters() {
        when(organizationRepository.findByStatus(eq(OrganizationStatus.ACTIVE), any(org.springframework.data.domain.Pageable.class)))
                .thenReturn(new org.springframework.data.domain.PageImpl<>(List.of(activeOrg)));
        assertEquals(1, adminOrganizationService.list("active", 0, 20).getContent().size());
    }
}
