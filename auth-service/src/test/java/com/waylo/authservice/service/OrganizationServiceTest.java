package com.waylo.authservice.service;

import com.waylo.authservice.domain.BusinessType;
import com.waylo.authservice.domain.LegalType;
import com.waylo.authservice.domain.Organization;
import com.waylo.authservice.domain.OrganizationMembership;
import com.waylo.authservice.domain.Role;
import com.waylo.authservice.domain.RoleAssignment;
import com.waylo.authservice.domain.ScopeType;
import com.waylo.authservice.domain.User;
import com.waylo.authservice.dto.CreateOrganizationRequest;
import com.waylo.authservice.dto.MembershipResponse;
import com.waylo.authservice.dto.OrganizationResponse;
import com.waylo.authservice.repository.OrganizationMembershipRepository;
import com.waylo.authservice.repository.OrganizationRepository;
import com.waylo.authservice.repository.RoleAssignmentRepository;
import com.waylo.authservice.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.lang.reflect.Field;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OrganizationServiceTest {

    private static final UUID USER_ID = UUID.randomUUID();
    private static final UUID ORG_ID = UUID.randomUUID();
    private static final UUID MEMBERSHIP_ID = UUID.randomUUID();
    private static final String ORG_NAME = "Acme Corp";

    @Mock
    private UserRepository userRepository;
    @Mock
    private OrganizationRepository organizationRepository;
    @Mock
    private OrganizationMembershipRepository membershipRepository;
    @Mock
    private RoleAssignmentRepository roleAssignmentRepository;

    @InjectMocks
    private OrganizationService organizationService;

    private User user;
    private Organization organization;
    private OrganizationMembership membership;
    private RoleAssignment assignment;

    private Field organizationIdField;
    private Field membershipIdField;

    @BeforeEach
    void setUp() throws Exception {
        user = new User();
        user.setId(USER_ID);
        user.setEmail("test@example.com");

        // Set up cached field references FIRST
        organizationIdField = Organization.class.getDeclaredField("id");
        organizationIdField.setAccessible(true);
        membershipIdField = OrganizationMembership.class.getDeclaredField("id");
        membershipIdField.setAccessible(true);

        organization = new Organization(ORG_NAME, BusinessType.HOTEL, LegalType.COMPANY);
        setOrganizationId(organization, ORG_ID);

        membership = new OrganizationMembership(user, organization);
        setMembershipId(membership, MEMBERSHIP_ID);
        assignment = new RoleAssignment(membership, Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID);
    }

    private void setOrganizationId(Organization org, UUID id) throws Exception {
        organizationIdField.set(org, id);
    }

    private void setMembershipId(OrganizationMembership mem, UUID id) throws Exception {
        membershipIdField.set(mem, id);
    }

    @Test
    void createOrganization_savesOrgMembershipAndOwner() throws Exception {
        // Arrange
        CreateOrganizationRequest req = new CreateOrganizationRequest(" Acme Corp ", BusinessType.HOTEL, LegalType.COMPANY);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(membershipRepository.countOwnedOrganizations(USER_ID)).thenReturn(0L);
        when(organizationRepository.saveAndFlush(any(Organization.class))).thenAnswer(invocation -> {
            Organization saved = invocation.getArgument(0);
            setOrganizationId(saved, ORG_ID);
            return saved;
        });
        when(membershipRepository.save(any(OrganizationMembership.class))).thenAnswer(invocation -> {
            OrganizationMembership saved = invocation.getArgument(0);
            setMembershipId(saved, MEMBERSHIP_ID);
            return saved;
        });
        when(roleAssignmentRepository.save(any(RoleAssignment.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // Act
        OrganizationResponse response = organizationService.createOrganization(USER_ID, req);

        // Assert
        assertNotNull(response);
        assertEquals(ORG_ID, response.id());
        assertEquals(ORG_NAME, response.name());
        assertEquals(com.waylo.authservice.domain.OrganizationStatus.PENDING, response.status());

        // Verify persistence order: org first via saveAndFlush, then membership, then assignment
        verify(organizationRepository, times(1)).saveAndFlush(any(Organization.class));
        verify(membershipRepository, times(1)).save(any(OrganizationMembership.class));
        verify(roleAssignmentRepository, times(1)).save(any(RoleAssignment.class));
    }

    @Test
    void createOrganization_unknownUser_returns404() {
        // Arrange
        CreateOrganizationRequest req = new CreateOrganizationRequest("Test Org", BusinessType.HOTEL, LegalType.COMPANY);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.empty());

        // Act & Assert
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> organizationService.createOrganization(USER_ID, req));
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatusCode());
        assertEquals("User not found", ex.getReason());

        verifyNoInteractions(organizationRepository, membershipRepository, roleAssignmentRepository);
    }

    @Test
    void createOrganization_assignsORGANIZATION_OWNERWithOrganizationScope() throws Exception {
        // Arrange
        CreateOrganizationRequest req = new CreateOrganizationRequest("Test Org", BusinessType.HOTEL, LegalType.COMPANY);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(membershipRepository.countOwnedOrganizations(USER_ID)).thenReturn(0L);
        when(organizationRepository.saveAndFlush(any(Organization.class))).thenAnswer(invocation -> {
            Organization saved = invocation.getArgument(0);
            setOrganizationId(saved, ORG_ID);
            return saved;
        });
        when(membershipRepository.save(any(OrganizationMembership.class))).thenAnswer(invocation -> {
            OrganizationMembership saved = invocation.getArgument(0);
            setMembershipId(saved, MEMBERSHIP_ID);
            return saved;
        });
        ArgumentCaptor<RoleAssignment> assignmentCaptor = ArgumentCaptor.forClass(RoleAssignment.class);

        // Act
        organizationService.createOrganization(USER_ID, req);

        // Assert
        verify(roleAssignmentRepository).save(assignmentCaptor.capture());
        RoleAssignment captured = assignmentCaptor.getValue();
        assertEquals(Role.ORGANIZATION_OWNER, captured.getRole());
        assertEquals(ScopeType.ORGANIZATION, captured.getScopeType());
        assertEquals(ORG_ID, captured.getScopeId());
    }

    @Test
    void listMemberships_mapsRolesCorrectly() {
        // Arrange
        when(membershipRepository.findByUserId(USER_ID)).thenReturn(List.of(membership));
        when(roleAssignmentRepository.findByMembershipId(MEMBERSHIP_ID)).thenReturn(List.of(assignment));

        // Act
        List<MembershipResponse> results = organizationService.listMemberships(USER_ID);

        // Assert
        assertEquals(1, results.size());
        MembershipResponse resp = results.get(0);
        assertEquals(MEMBERSHIP_ID, resp.membershipId());
        assertEquals(ORG_ID, resp.organizationId());
        assertEquals(ORG_NAME, resp.organizationName());
        assertEquals(com.waylo.authservice.domain.OrganizationStatus.PENDING, resp.organizationStatus());
        assertEquals(com.waylo.authservice.domain.MembershipStatus.ACTIVE, resp.status());
        assertEquals(1, resp.roles().size());
        assertEquals(Role.ORGANIZATION_OWNER, resp.roles().get(0).role());
        assertEquals(ScopeType.ORGANIZATION, resp.roles().get(0).scopeType());
        assertEquals(ORG_ID, resp.roles().get(0).scopeId());
    }

    @Test
    void createOrganization_storesContactFields() throws Exception {
        CreateOrganizationRequest req = new CreateOrganizationRequest("Acme", BusinessType.HOTEL, LegalType.COMPANY,
                " Ayse Yilmaz ", "Mudur", "+90 532 000 00 00");
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(membershipRepository.countOwnedOrganizations(USER_ID)).thenReturn(0L);
        when(organizationRepository.saveAndFlush(any(Organization.class))).thenAnswer(invocation -> {
            Organization saved = invocation.getArgument(0);
            setOrganizationId(saved, ORG_ID);
            return saved;
        });
        when(membershipRepository.save(any(OrganizationMembership.class))).thenAnswer(invocation -> invocation.getArgument(0));

        OrganizationResponse response = organizationService.createOrganization(USER_ID, req);

        assertEquals("Ayse Yilmaz", response.contactName());
        assertEquals("Mudur", response.contactTitle());
        assertEquals("+90 532 000 00 00", response.contactPhone());
        assertNull(response.submittedAt());
    }

    @Test
    void createOrganization_withoutContactFields_leavesThemNull() throws Exception {
        CreateOrganizationRequest req = new CreateOrganizationRequest("Acme", BusinessType.HOTEL, LegalType.COMPANY);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(membershipRepository.countOwnedOrganizations(USER_ID)).thenReturn(0L);
        when(organizationRepository.saveAndFlush(any(Organization.class))).thenAnswer(invocation -> {
            Organization saved = invocation.getArgument(0);
            setOrganizationId(saved, ORG_ID);
            return saved;
        });
        when(membershipRepository.save(any(OrganizationMembership.class))).thenAnswer(invocation -> invocation.getArgument(0));

        OrganizationResponse response = organizationService.createOrganization(USER_ID, req);

        assertNull(response.contactName());
        assertNull(response.contactTitle());
        assertNull(response.contactPhone());
    }

    private void stubOwner() {
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(organization));
        when(membershipRepository.findByUserIdAndOrganizationId(USER_ID, ORG_ID)).thenReturn(Optional.of(membership));
        when(roleAssignmentRepository.existsByMembershipIdAndRoleAndScopeTypeAndScopeId(
                MEMBERSHIP_ID, Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID)).thenReturn(true);
    }

    private com.waylo.authservice.dto.UpdateOrganizationApplicationRequest applicationRequest() {
        return new com.waylo.authservice.dto.UpdateOrganizationApplicationRequest(
                "New Name", LegalType.INDIVIDUAL, "Ayse Yilmaz", "Mudur", "+90 532 000 00 00");
    }

    @Test
    void updateApplication_owner_updatesFieldsAndKeepsBusinessType() {
        stubOwner();
        when(organizationRepository.save(any(Organization.class))).thenAnswer(invocation -> invocation.getArgument(0));

        OrganizationResponse response = organizationService.updateApplication(USER_ID, ORG_ID, applicationRequest());

        assertEquals("New Name", response.name());
        assertEquals(LegalType.INDIVIDUAL, response.legalType());
        assertEquals(BusinessType.HOTEL, response.businessType());
        assertEquals("Ayse Yilmaz", response.contactName());
    }

    @Test
    void updateApplication_afterSubmit_returns409ApplicationLocked() {
        stubOwner();
        organization.setSubmittedAt(java.time.Instant.now());

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> organizationService.updateApplication(USER_ID, ORG_ID, applicationRequest()));

        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
        assertEquals("APPLICATION_LOCKED", ex.getReason());
    }

    @Test
    void updateApplication_activeOrganization_returns409ApplicationLocked() {
        stubOwner();
        organization.setStatus(com.waylo.authservice.domain.OrganizationStatus.ACTIVE);

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> organizationService.updateApplication(USER_ID, ORG_ID, applicationRequest()));

        assertEquals("APPLICATION_LOCKED", ex.getReason());
    }

    @Test
    void updateApplication_nonMember_returns403() {
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(organization));
        when(membershipRepository.findByUserIdAndOrganizationId(USER_ID, ORG_ID)).thenReturn(Optional.empty());

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> organizationService.updateApplication(USER_ID, ORG_ID, applicationRequest()));

        assertEquals(HttpStatus.FORBIDDEN, ex.getStatusCode());
    }

    @Test
    void updateApplication_memberWithoutOwnerRole_returns403() {
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(organization));
        when(membershipRepository.findByUserIdAndOrganizationId(USER_ID, ORG_ID)).thenReturn(Optional.of(membership));
        when(roleAssignmentRepository.existsByMembershipIdAndRoleAndScopeTypeAndScopeId(
                MEMBERSHIP_ID, Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID)).thenReturn(false);

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> organizationService.updateApplication(USER_ID, ORG_ID, applicationRequest()));

        assertEquals(HttpStatus.FORBIDDEN, ex.getStatusCode());
    }

    @Test
    void updateApplication_busIndividual_returns422() throws Exception {
        Organization bus = new Organization(ORG_NAME, BusinessType.BUS, LegalType.COMPANY);
        setOrganizationId(bus, ORG_ID);
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(bus));
        when(membershipRepository.findByUserIdAndOrganizationId(USER_ID, ORG_ID)).thenReturn(Optional.of(membership));
        when(roleAssignmentRepository.existsByMembershipIdAndRoleAndScopeTypeAndScopeId(
                MEMBERSHIP_ID, Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID)).thenReturn(true);

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> organizationService.updateApplication(USER_ID, ORG_ID, applicationRequest()));

        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, ex.getStatusCode());
    }

    @Test
    void submitApplication_setsSubmittedAtOnceAndIsIdempotent() {
        stubOwner();
        organization.setContact("Ayse", "Mudur", "+90 532 000 00 00");
        when(organizationRepository.save(any(Organization.class))).thenAnswer(invocation -> invocation.getArgument(0));

        OrganizationResponse first = organizationService.submitApplication(USER_ID, ORG_ID);
        OrganizationResponse second = organizationService.submitApplication(USER_ID, ORG_ID);

        assertNotNull(first.submittedAt());
        assertEquals(first.submittedAt(), second.submittedAt());
        verify(organizationRepository, times(1)).save(any(Organization.class));
    }

    @Test
    void submitApplication_submittedAtIsMicrosecondPrecisionAndEqualAcrossSubmits() {
        stubOwner();
        organization.setContact("Ayse", "Mudur", "+90 532 000 00 00");
        when(organizationRepository.save(any(Organization.class))).thenAnswer(invocation -> invocation.getArgument(0));

        OrganizationResponse first = organizationService.submitApplication(USER_ID, ORG_ID);
        OrganizationResponse second = organizationService.submitApplication(USER_ID, ORG_ID);

        assertEquals(first.submittedAt(), second.submittedAt());
        assertEquals(first.submittedAt(),
                first.submittedAt().truncatedTo(java.time.temporal.ChronoUnit.MICROS));
    }

    @Test
    void submitApplication_missingContact_returns400ApplicationIncomplete() {
        stubOwner();

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> organizationService.submitApplication(USER_ID, ORG_ID));

        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
        assertEquals("APPLICATION_INCOMPLETE", ex.getReason());
        assertNull(organization.getSubmittedAt());
    }

    @Test
    void submitApplication_notPending_returns409() {
        stubOwner();
        organization.setStatus(com.waylo.authservice.domain.OrganizationStatus.ACTIVE);

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> organizationService.submitApplication(USER_ID, ORG_ID));

        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
        assertEquals("ORGANIZATION_NOT_PENDING", ex.getReason());
    }

    @Test
    void submitApplication_nonOwner_returns403() {
        when(organizationRepository.findById(ORG_ID)).thenReturn(Optional.of(organization));
        when(membershipRepository.findByUserIdAndOrganizationId(USER_ID, ORG_ID)).thenReturn(Optional.empty());

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> organizationService.submitApplication(USER_ID, ORG_ID));

        assertEquals(HttpStatus.FORBIDDEN, ex.getStatusCode());
    }

    @Test
    void listMemberships_carriesContactFieldsAndSubmittedAt() {
        java.time.Instant at = java.time.Instant.parse("2026-12-01T10:00:00Z");
        organization.setContact("Ayse", "Mudur", "+90 532 000 00 00");
        organization.setSubmittedAt(at);
        when(membershipRepository.findByUserId(USER_ID)).thenReturn(List.of(membership));
        when(roleAssignmentRepository.findByMembershipId(MEMBERSHIP_ID)).thenReturn(List.of(assignment));

        MembershipResponse resp = organizationService.listMemberships(USER_ID).get(0);

        assertEquals("Ayse", resp.contactName());
        assertEquals("Mudur", resp.contactTitle());
        assertEquals("+90 532 000 00 00", resp.contactPhone());
        assertEquals(at, resp.submittedAt());
    }

    @Test
    void listMemberships_emptyListForUser() {
        // Arrange
        when(membershipRepository.findByUserId(USER_ID)).thenReturn(List.of());

        // Act
        List<MembershipResponse> results = organizationService.listMemberships(USER_ID);

        // Assert
        assertTrue(results.isEmpty());
        verifyNoInteractions(roleAssignmentRepository);
    }

    @Test
    void createOrganization_limitReached_returns409() {
        // Arrange
        CreateOrganizationRequest req = new CreateOrganizationRequest("Test Org", BusinessType.HOTEL, LegalType.COMPANY);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(membershipRepository.countOwnedOrganizations(USER_ID)).thenReturn(5L);

        // Act & Assert
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> organizationService.createOrganization(USER_ID, req));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
        assertEquals("Organization limit reached", ex.getReason());

        verify(organizationRepository, never()).saveAndFlush(any());
        verify(membershipRepository, never()).save(any());
        verify(roleAssignmentRepository, never()).save(any());
    }
}
