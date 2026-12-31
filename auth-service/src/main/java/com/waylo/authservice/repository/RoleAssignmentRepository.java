package com.waylo.authservice.repository;

import com.waylo.authservice.domain.Role;
import com.waylo.authservice.domain.RoleAssignment;
import com.waylo.authservice.domain.ScopeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface RoleAssignmentRepository extends JpaRepository<RoleAssignment, UUID> {

    @Query("select r from RoleAssignment r where r.membership.id = :membershipId")
    List<RoleAssignment> findByMembershipId(@Param("membershipId") UUID membershipId);

    @Query("select case when count(r) > 0 then true else false end from RoleAssignment r "
            + "where r.membership.id = :membershipId and r.role = :role and r.scopeType = :scopeType and r.scopeId = :scopeId")
    boolean existsByMembershipIdAndRoleAndScopeTypeAndScopeId(
            @Param("membershipId") UUID membershipId,
            @Param("role") Role role,
            @Param("scopeType") ScopeType scopeType,
            @Param("scopeId") UUID scopeId);

    RoleAssignment findByIdAndOrganizationId(UUID id, UUID organizationId);

    @Query("select count(r) from RoleAssignment r where r.membership.organization.id = :organizationId and r.membership.status = com.waylo.authservice.domain.MembershipStatus.ACTIVE and r.role = com.waylo.authservice.domain.Role.ORGANIZATION_OWNER")
    long countActiveOrganizationOwners(@Param("organizationId") UUID organizationId);

    @Query("select r from RoleAssignment r join fetch r.membership m join fetch m.user "
            + "where r.organizationId = :organizationId and m.status = com.waylo.authservice.domain.MembershipStatus.ACTIVE "
            + "order by r.createdAt")
    List<RoleAssignment> findAllByOrganization(@Param("organizationId") UUID organizationId);

    /** E-mails of ACTIVE members holding ORGANIZATION_OWNER or HOTEL_OWNER in the organization (partner notification recipients). */
    @Query("select distinct m.user.email from RoleAssignment r join r.membership m "
            + "where r.organizationId = :organizationId and m.status = com.waylo.authservice.domain.MembershipStatus.ACTIVE "
            + "and r.role in (com.waylo.authservice.domain.Role.ORGANIZATION_OWNER, com.waylo.authservice.domain.Role.HOTEL_OWNER) "
            + "order by m.user.email")
    List<String> findOwnerEmails(@Param("organizationId") UUID organizationId);

    /** Same as findOwnerEmails plus ACTIVE HOTEL_MANAGER members (support case mails go to owners and managers). */
    @Query("select distinct m.user.email from RoleAssignment r join r.membership m "
            + "where r.organizationId = :organizationId and m.status = com.waylo.authservice.domain.MembershipStatus.ACTIVE "
            + "and r.role in (com.waylo.authservice.domain.Role.ORGANIZATION_OWNER, com.waylo.authservice.domain.Role.HOTEL_OWNER, "
            + "com.waylo.authservice.domain.Role.HOTEL_MANAGER) "
            + "order by m.user.email")
    List<String> findOwnerAndManagerEmails(@Param("organizationId") UUID organizationId);

    /** ORGANIZATION_OWNER grants of the organizations with their users, oldest first (admin list, contract 5.8). */
    @Query("select r from RoleAssignment r join fetch r.membership m join fetch m.user "
            + "where r.organizationId in :organizationIds and r.role = com.waylo.authservice.domain.Role.ORGANIZATION_OWNER "
            + "order by r.createdAt")
    List<RoleAssignment> findOwnersOf(@Param("organizationIds") java.util.Collection<UUID> organizationIds);
}
