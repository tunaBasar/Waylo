package com.waylo.authservice.service;

import com.waylo.authservice.domain.*;
import com.waylo.authservice.dto.AccessDecision;
import com.waylo.authservice.repository.AccessQueryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AccessServiceTest {

    @Mock
    private AccessQueryRepository accessQueryRepository;

    @InjectMocks
    private AccessService accessService;

    private static final UUID USER_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID ORG_ID = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final UUID HOTEL_ID = UUID.fromString("33333333-3333-3333-3333-333333333333");
    private static final UUID OTHER_HOTEL_ID = UUID.fromString("44444444-4444-4444-4444-444444444444");
    private static final UUID CAR_ORG_ID = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID HOTEL_ORG_ID = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");

    // ---- Null-input tests ----

    @Nested
    @DisplayName("Null input handling")
    class NullInputTests {

        @Test
        @DisplayName("null userId -> denied")
        void nullUserId_denied() {
            AccessDecision decision = accessService.check(null, ORG_ID, HOTEL_ID, Permission.HOTEL_MANAGE);
            assertFalse(decision.allowed());
            assertTrue(decision.roles().isEmpty());
        }

        @Test
        @DisplayName("null organizationId -> denied")
        void nullOrganizationId_denied() {
            AccessDecision decision = accessService.check(USER_ID, null, HOTEL_ID, Permission.HOTEL_MANAGE);
            assertFalse(decision.allowed());
            assertTrue(decision.roles().isEmpty());
        }

        @Test
        @DisplayName("ORG-SUSPEND: a suspended company serves paid bookings (read, redeem), nothing else")
        void suspendedOrg_readOnly() {
            var grant = makeGrant(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of());
            when(accessQueryRepository.findSuspendedGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));
            assertTrue(accessService.check(USER_ID, ORG_ID, null, Permission.RESERVATION_READ).allowed());
            assertTrue(accessService.check(USER_ID, ORG_ID, null, Permission.RESERVATION_REDEEM).allowed()); // serve paid
            assertFalse(accessService.check(USER_ID, ORG_ID, null, Permission.PACKAGE_MANAGE).allowed());
            assertFalse(accessService.check(USER_ID, ORG_ID, null, Permission.FINANCE_READ).allowed());
            assertFalse(accessService.check(USER_ID, ORG_ID, null, Permission.HOTEL_CREATE).allowed());
        }

        @Test
        @DisplayName("null hotelId with ORGANIZATION_OWNER -> allowed")
        void nullHotelId_orgOwner_allowed() {
            var grant = makeGrant(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, null, Permission.HOTEL_CREATE);
            assertTrue(decision.allowed());
        }

        @Test
        @DisplayName("null hotelId with HOTEL_MANAGER -> denied")
        void nullHotelId_hotelManager_denied() {
            var grant = makeGrant(Role.HOTEL_MANAGER, ScopeType.HOTEL, HOTEL_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, null, Permission.HOTEL_MANAGE);
            assertFalse(decision.allowed());
        }

        @Test
        @DisplayName("HOTEL_READ allowed for any active member, denied for no grants")
        void hotelRead_anyMember() {
            var grant = makeGrant(Role.HOTEL_STAFF, ScopeType.HOTEL, HOTEL_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));
            assertTrue(accessService.check(USER_ID, ORG_ID, null, Permission.HOTEL_READ).allowed());

            UUID other = UUID.randomUUID();
            when(accessQueryRepository.findActiveGrants(USER_ID, other)).thenReturn(List.of());
            assertFalse(accessService.check(USER_ID, other, null, Permission.HOTEL_READ).allowed());
        }

        @Test
        @DisplayName("RESERVATION_READ allowed for every business role, denied for no grants")
        void reservationRead_allRoles() {
            for (Role role : Role.values()) {
                var grant = makeGrant(role, ScopeType.ORGANIZATION, ORG_ID);
                when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));
                assertTrue(accessService.check(USER_ID, ORG_ID, null, Permission.RESERVATION_READ).allowed(), role.name());
            }
            UUID other = UUID.randomUUID();
            when(accessQueryRepository.findActiveGrants(USER_ID, other)).thenReturn(List.of());
            assertFalse(accessService.check(USER_ID, other, null, Permission.RESERVATION_READ).allowed());
        }

        @Test
        @DisplayName("FINANCE_READ allowed for owner, hotel owner and manager, denied for staff and no grants")
        void financeRead_ownersAndManagersOnly() {
            for (Role role : Role.values()) {
                var grant = makeGrant(role, ScopeType.ORGANIZATION, ORG_ID);
                when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));
                boolean expected = role == Role.ORGANIZATION_OWNER || role == Role.HOTEL_OWNER || role == Role.HOTEL_MANAGER;
                assertEquals(expected, accessService.check(USER_ID, ORG_ID, null, Permission.FINANCE_READ).allowed(), role.name());
            }
            UUID other = UUID.randomUUID();
            when(accessQueryRepository.findActiveGrants(USER_ID, other)).thenReturn(List.of());
            assertFalse(accessService.check(USER_ID, other, null, Permission.FINANCE_READ).allowed());
        }

        @Test
        @DisplayName("PACKAGE_MANAGE allowed for owner, hotel owner and manager, denied for staff and no grants")
        void packageManage_ownersAndManagersOnly() {
            for (Role role : Role.values()) {
                var grant = makeGrant(role, ScopeType.ORGANIZATION, ORG_ID);
                when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));
                boolean expected = role == Role.ORGANIZATION_OWNER || role == Role.HOTEL_OWNER || role == Role.HOTEL_MANAGER;
                assertEquals(expected, accessService.check(USER_ID, ORG_ID, null, Permission.PACKAGE_MANAGE).allowed(), role.name());
            }
            var staff = makeGrant(Role.HOTEL_STAFF, ScopeType.ORGANIZATION, ORG_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(staff));
            assertFalse(accessService.check(USER_ID, ORG_ID, null, Permission.PACKAGE_MANAGE).allowed());
            UUID other = UUID.randomUUID();
            when(accessQueryRepository.findActiveGrants(USER_ID, other)).thenReturn(List.of());
            assertFalse(accessService.check(USER_ID, other, null, Permission.PACKAGE_MANAGE).allowed());
        }

        @Test
        @DisplayName("RESERVATION_REDEEM allowed for every business role, denied for no grants")
        void reservationRedeem_allRoles() {
            for (Role role : Role.values()) {
                var grant = makeGrant(role, ScopeType.ORGANIZATION, ORG_ID);
                when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));
                assertTrue(accessService.check(USER_ID, ORG_ID, null, Permission.RESERVATION_REDEEM).allowed(), role.name());
            }
            UUID other = UUID.randomUUID();
            when(accessQueryRepository.findActiveGrants(USER_ID, other)).thenReturn(List.of());
            assertFalse(accessService.check(USER_ID, other, null, Permission.RESERVATION_REDEEM).allowed());
        }

        @Test
        @DisplayName("null permission -> denied")
        void nullPermission_denied() {
            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, null);
            assertFalse(decision.allowed());
            assertTrue(decision.roles().isEmpty());
        }
    }

    // ---- ORGANIZATION_OWNER tests ----

    @Nested
    @DisplayName("ORGANIZATION_OWNER")
    class OrganizationOwnerTests {

        @Test
        @DisplayName("ORGANIZATION_OWNER allows HOTEL_CREATE")
        void orgOwner_allowsHotelCreate() {
            var grant = makeGrant(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.HOTEL_CREATE);
            assertTrue(decision.allowed());
        }

        @Test
        @DisplayName("ORGANIZATION_OWNER allows HOTEL_MANAGE for any hotel")
        void orgOwner_allowsHotelManageAnyHotel() {
            var grant = makeGrant(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.HOTEL_MANAGE);
            assertTrue(decision.allowed());
        }

        @Test
        @DisplayName("ORGANIZATION_OWNER allows ROOM_MANAGE for any hotel")
        void orgOwner_allowsRoomManageAnyHotel() {
            var grant = makeGrant(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.ROOM_MANAGE);
            assertTrue(decision.allowed());
        }

        @Test
        @DisplayName("ORGANIZATION_OWNER allows with null hotelId")
        void orgOwner_nullHotelId_allowsCreate() {
            var grant = makeGrant(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, null, Permission.HOTEL_MANAGE);
            assertTrue(decision.allowed());
        }
    }

    // ---- HOTEL_MANAGER tests ----

    @Nested
    @DisplayName("HOTEL_MANAGER")
    class HotelManagerTests {

        @Test
        @DisplayName("HOTEL_MANAGER allowed on own hotel for HOTEL_MANAGE")
        void hotelManager_ownHotel_allowsManage() {
            var grant = makeGrant(Role.HOTEL_MANAGER, ScopeType.HOTEL, HOTEL_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.HOTEL_MANAGE);
            assertTrue(decision.allowed());
        }

        @Test
        @DisplayName("HOTEL_MANAGER allowed on own hotel for ROOM_MANAGE")
        void hotelManager_ownHotel_allowsRoomManage() {
            var grant = makeGrant(Role.HOTEL_MANAGER, ScopeType.HOTEL, HOTEL_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.ROOM_MANAGE);
            assertTrue(decision.allowed());
        }

        @Test
        @DisplayName("HOTEL_MANAGER denied HOTEL_CREATE even on own hotel")
        void hotelManager_deniedHotelCreate() {
            var grant = makeGrant(Role.HOTEL_MANAGER, ScopeType.HOTEL, HOTEL_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.HOTEL_CREATE);
            assertFalse(decision.allowed());
        }

        @Test
        @DisplayName("HOTEL_MANAGER denied on another hotel")
        void hotelManager_anotherHotel_denied() {
            var grant = makeGrant(Role.HOTEL_MANAGER, ScopeType.HOTEL, HOTEL_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, OTHER_HOTEL_ID, Permission.HOTEL_MANAGE);
            assertFalse(decision.allowed());
        }

        @Test
        @DisplayName("HOTEL_MANAGER denied on another hotel for ROOM_MANAGE")
        void hotelManager_anotherHotel_deniedRoomManage() {
            var grant = makeGrant(Role.HOTEL_MANAGER, ScopeType.HOTEL, HOTEL_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, OTHER_HOTEL_ID, Permission.ROOM_MANAGE);
            assertFalse(decision.allowed());
        }
    }

    // ---- HOTEL_OWNER tests ----

    @Nested
    @DisplayName("HOTEL_OWNER")
    class HotelOwnerTests {

        @Test
        @DisplayName("HOTEL_OWNER allowed on own hotel for HOTEL_MANAGE")
        void hotelOwner_ownHotel_allowsManage() {
            var grant = makeGrant(Role.HOTEL_OWNER, ScopeType.HOTEL, HOTEL_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.HOTEL_MANAGE);
            assertTrue(decision.allowed());
        }

        @Test
        @DisplayName("HOTEL_OWNER allowed on own hotel for ROOM_MANAGE")
        void hotelOwner_ownHotel_allowsRoomManage() {
            var grant = makeGrant(Role.HOTEL_OWNER, ScopeType.HOTEL, HOTEL_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.ROOM_MANAGE);
            assertTrue(decision.allowed());
        }

        @Test
        @DisplayName("HOTEL_OWNER denied HOTEL_CREATE")
        void hotelOwner_deniedHotelCreate() {
            var grant = makeGrant(Role.HOTEL_OWNER, ScopeType.HOTEL, HOTEL_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.HOTEL_CREATE);
            assertFalse(decision.allowed());
        }
    }

    // ---- HOTEL_STAFF tests ----

    @Nested
    @DisplayName("HOTEL_STAFF")
    class HotelStaffTests {

        @Test
        @DisplayName("HOTEL_STAFF denied all permissions")
        void hotelStaff_deniedAll() {
            var grant = makeGrant(Role.HOTEL_STAFF, ScopeType.HOTEL, HOTEL_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            assertFalse(accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.HOTEL_CREATE).allowed());
            assertFalse(accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.HOTEL_MANAGE).allowed());
            assertFalse(accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.ROOM_MANAGE).allowed());
        }
    }

    // ---- No grants tests ----

    @Nested
    @DisplayName("No grants (empty result)")
    class NoGrantsTests {

        @Test
        @DisplayName("No active grants -> denied")
        void noGrants_denied() {
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of());

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.HOTEL_MANAGE);
            assertFalse(decision.allowed());
            assertTrue(decision.roles().isEmpty());
        }
    }

    // ---- Repository exception tests ----

    @Nested
    @DisplayName("Repository exception -> fail closed")
    class RepositoryExceptionTests {

        @Test
        @DisplayName("Repository throws -> denied")
        void repositoryThrows_denied() {
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID))
                    .thenThrow(new RuntimeException("DB connection failed"));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.HOTEL_MANAGE);
            assertFalse(decision.allowed());
            assertTrue(decision.roles().isEmpty());
        }
    }

    // ---- Role names test ----

    @Nested
    @DisplayName("Role names in response")
    class RoleNamesTests {

        @Test
        @DisplayName("Response includes role names when allowed")
        void responseContainsRoleNames() {
            var grant = makeGrant(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.HOTEL_CREATE);
            assertTrue(decision.allowed());
            assertEquals(List.of("ORGANIZATION_OWNER"), decision.roles());
        }

        @Test
        @DisplayName("Empty roles when denied due to no grants")
        void emptyRolesOnDenied() {
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of());

            AccessDecision decision = accessService.check(USER_ID, ORG_ID, HOTEL_ID, Permission.HOTEL_MANAGE);
            assertFalse(decision.allowed());
            assertTrue(decision.roles().isEmpty());
        }
    }

    // ---- Direct evaluation tests (static method) ----

    @Nested
    @DisplayName("Direct evaluation logic")
    class DirectEvaluationTests {

        @Test
        @DisplayName("evaluate returns true for org owner")
        void evaluate_orgOwner_true() {
            var grant = makeGrant(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID);
            assertTrue(AccessService.evaluate(List.of(grant), HOTEL_ID, Permission.HOTEL_CREATE));
        }

        @Test
        @DisplayName("evaluate returns false for org owner without org scope")
        void evaluate_orgOwner_noOrgScope_false() {
            var grant = makeGrant(Role.ORGANIZATION_OWNER, ScopeType.HOTEL, HOTEL_ID);
            assertFalse(AccessService.evaluate(List.of(grant), HOTEL_ID, Permission.HOTEL_CREATE));
        }
    }

    // ---- FLEET_MANAGE matrix tests ----

    @Nested
    @DisplayName("FLEET_MANAGE")
    class FleetManageTests {

        @Test
        @DisplayName("ORGANIZATION_OWNER of CAR_RENTAL org is allowed")
        void fleetManage_carOrgOwner_allowed() {
            var grant = makeGrantWithBusinessType(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION,
                    CAR_ORG_ID, BusinessType.CAR_RENTAL);
            when(accessQueryRepository.findActiveGrants(USER_ID, CAR_ORG_ID)).thenReturn(List.of(grant));

            assertTrue(accessService.check(USER_ID, CAR_ORG_ID, null, Permission.FLEET_MANAGE).allowed());
        }

        @Test
        @DisplayName("ORGANIZATION_OWNER of HOTEL org is denied")
        void fleetManage_hotelOrgOwner_denied() {
            var grant = makeGrantWithBusinessType(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION,
                    HOTEL_ORG_ID, BusinessType.HOTEL);
            when(accessQueryRepository.findActiveGrants(USER_ID, HOTEL_ORG_ID)).thenReturn(List.of(grant));

            assertFalse(accessService.check(USER_ID, HOTEL_ORG_ID, null, Permission.FLEET_MANAGE).allowed());
        }

        @Test
        @DisplayName("Non-owner role denied even on CAR_RENTAL org")
        void fleetManage_nonOwner_denied() {
            var grant = makeGrantWithBusinessType(Role.HOTEL_MANAGER, ScopeType.HOTEL, HOTEL_ID,
                    BusinessType.CAR_RENTAL);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            assertFalse(accessService.check(USER_ID, ORG_ID, null, Permission.FLEET_MANAGE).allowed());
        }

        @Test
        @DisplayName("ORGANIZATION_OWNER without org scope denied on CAR_RENTAL org")
        void fleetManage_orgOwnerHotelScope_denied() {
            var grant = makeGrantWithBusinessType(Role.ORGANIZATION_OWNER, ScopeType.HOTEL, HOTEL_ID,
                    BusinessType.CAR_RENTAL);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));

            assertFalse(accessService.check(USER_ID, ORG_ID, null, Permission.FLEET_MANAGE).allowed());
        }
    }

    // ---- BUSINESS-STAFF-CONTRACT (D128): ORGANIZATION_STAFF of car, bus and agency ----

    @Nested
    @DisplayName("ORGANIZATION_STAFF")
    class OrganizationStaffTests {

        private void staffOf(BusinessType type) {
            var staff = makeGrantWithBusinessType(Role.ORGANIZATION_STAFF, ScopeType.ORGANIZATION, CAR_ORG_ID, type);
            when(accessQueryRepository.findActiveGrants(USER_ID, CAR_ORG_ID)).thenReturn(List.of(staff));
        }

        private boolean can(Permission p) { return accessService.check(USER_ID, CAR_ORG_ID, null, p).allowed(); }

        @Test
        @DisplayName("staff gets reservations, scan and the desk of his own kind of business, nothing else")
        void staff_dailyWorkOnly() {
            for (BusinessType type : List.of(BusinessType.CAR_RENTAL, BusinessType.BUS, BusinessType.TRAVEL_AGENCY)) {
                staffOf(type);
                assertTrue(can(Permission.RESERVATION_READ), type + " read");
                assertTrue(can(Permission.RESERVATION_REDEEM), type + " scan");
                assertEquals(type == BusinessType.CAR_RENTAL, can(Permission.RENTAL_DESK), type + " rental desk");
                assertEquals(type == BusinessType.BUS, can(Permission.BUS_DESK), type + " bus desk");
                assertEquals(type == BusinessType.TRAVEL_AGENCY, can(Permission.TOUR_DESK), type + " tour desk");
                for (Permission denied : List.of(Permission.FLEET_MANAGE, Permission.BUS_MANAGE, Permission.TOUR_MANAGE,
                        Permission.FINANCE_READ, Permission.PACKAGE_MANAGE, Permission.HOTEL_CREATE, Permission.HOTEL_MANAGE,
                        Permission.ROOM_MANAGE)) {
                    assertFalse(can(denied), type + " " + denied);
                }
            }
        }

        @Test
        @DisplayName("the owner keeps the desks, hotel staff gets none")
        void owner_hasDesk_hotelStaffNot() {
            var owner = makeGrantWithBusinessType(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, CAR_ORG_ID, BusinessType.CAR_RENTAL);
            when(accessQueryRepository.findActiveGrants(USER_ID, CAR_ORG_ID)).thenReturn(List.of(owner));
            assertTrue(can(Permission.RENTAL_DESK));
            var hotelStaff = makeGrantWithBusinessType(Role.HOTEL_STAFF, ScopeType.HOTEL, HOTEL_ID, BusinessType.HOTEL);
            when(accessQueryRepository.findActiveGrants(USER_ID, CAR_ORG_ID)).thenReturn(List.of(hotelStaff));
            assertFalse(can(Permission.RENTAL_DESK));
            assertFalse(can(Permission.BUS_DESK));
        }
    }

    // ---- HOTEL_CREATE on CAR_RENTAL org tests ----

    @Nested
    @DisplayName("HOTEL_CREATE on CAR_RENTAL org")
    class HotelCreateOnCarRentalTests {

        @Test
        @DisplayName("ORGANIZATION_OWNER of CAR_RENTAL org denied for HOTEL_CREATE")
        void hotelCreate_carOrg_denied() {
            var grant = makeGrantWithBusinessType(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION,
                    CAR_ORG_ID, BusinessType.CAR_RENTAL);
            when(accessQueryRepository.findActiveGrants(USER_ID, CAR_ORG_ID)).thenReturn(List.of(grant));

            assertFalse(accessService.check(USER_ID, CAR_ORG_ID, null, Permission.HOTEL_CREATE).allowed());
        }

        @Test
        @DisplayName("ORGANIZATION_OWNER of HOTEL org allowed for HOTEL_CREATE")
        void hotelCreate_hotelOrg_allowed() {
            var grant = makeGrantWithBusinessType(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION,
                    HOTEL_ORG_ID, BusinessType.HOTEL);
            when(accessQueryRepository.findActiveGrants(USER_ID, HOTEL_ORG_ID)).thenReturn(List.of(grant));

            assertTrue(accessService.check(USER_ID, HOTEL_ORG_ID, null, Permission.HOTEL_CREATE).allowed());
        }
    }

    @Nested
    @DisplayName("TOUR_MANAGE")
    class TourManageTests {

        @Test
        @DisplayName("Only the owner of a TRAVEL_AGENCY org may manage tours; agencies cannot create hotels")
        void tourManage_onlyAgencyOwner() {
            var agency = makeGrantWithBusinessType(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION,
                    CAR_ORG_ID, BusinessType.TRAVEL_AGENCY);
            when(accessQueryRepository.findActiveGrants(USER_ID, CAR_ORG_ID)).thenReturn(List.of(agency));
            assertTrue(accessService.check(USER_ID, CAR_ORG_ID, null, Permission.TOUR_MANAGE).allowed());
            assertFalse(accessService.check(USER_ID, CAR_ORG_ID, null, Permission.HOTEL_CREATE).allowed());
            for (BusinessType type : List.of(BusinessType.HOTEL, BusinessType.CAR_RENTAL, BusinessType.BUS)) {
                var grant = makeGrantWithBusinessType(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID, type);
                when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));
                assertFalse(accessService.check(USER_ID, ORG_ID, null, Permission.TOUR_MANAGE).allowed());
            }
        }
    }

    @Nested
    @DisplayName("BUS_MANAGE")
    class BusManageTests {

        @Test
        @DisplayName("ORGANIZATION_OWNER of BUS org is allowed")
        void busManage_busOrgOwner_allowed() {
            var grant = makeGrantWithBusinessType(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION,
                    CAR_ORG_ID, BusinessType.BUS);
            when(accessQueryRepository.findActiveGrants(USER_ID, CAR_ORG_ID)).thenReturn(List.of(grant));
            assertTrue(accessService.check(USER_ID, CAR_ORG_ID, null, Permission.BUS_MANAGE).allowed());
        }

        @Test
        @DisplayName("Owners of HOTEL and CAR_RENTAL orgs are denied")
        void busManage_otherTypes_denied() {
            for (BusinessType type : List.of(BusinessType.HOTEL, BusinessType.CAR_RENTAL)) {
                var grant = makeGrantWithBusinessType(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION,
                        ORG_ID, type);
                when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));
                assertFalse(accessService.check(USER_ID, ORG_ID, null, Permission.BUS_MANAGE).allowed());
            }
        }

        @Test
        @DisplayName("Non-owner denied on BUS org")
        void busManage_nonOwner_denied() {
            var grant = makeGrantWithBusinessType(Role.HOTEL_MANAGER, ScopeType.HOTEL, HOTEL_ID, BusinessType.BUS);
            when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(grant));
            assertFalse(accessService.check(USER_ID, ORG_ID, null, Permission.BUS_MANAGE).allowed());
        }

        @Test
        @DisplayName("BUS org owner cannot HOTEL_CREATE or FLEET_MANAGE but can redeem")
        void busOrg_otherPermissions() {
            var grant = makeGrantWithBusinessType(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION,
                    CAR_ORG_ID, BusinessType.BUS);
            when(accessQueryRepository.findActiveGrants(USER_ID, CAR_ORG_ID)).thenReturn(List.of(grant));
            assertFalse(accessService.check(USER_ID, CAR_ORG_ID, null, Permission.HOTEL_CREATE).allowed());
            assertFalse(accessService.check(USER_ID, CAR_ORG_ID, null, Permission.FLEET_MANAGE).allowed());
            assertTrue(accessService.check(USER_ID, CAR_ORG_ID, null, Permission.RESERVATION_REDEEM).allowed());
        }
    }

    // ---- Helper: create a mocked RoleAssignment ----

    // ---- D148 hotel scope ----

    @Test
    @DisplayName("D148: a hotel manager and staff of hotel A get hotel A as scope, the owner every hotel")
    void d148_scopeOfTheAllowingGrants() {
        var manager = makeGrant(Role.HOTEL_MANAGER, ScopeType.HOTEL, HOTEL_ID);
        when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(manager));
        AccessDecision d = accessService.check(USER_ID, ORG_ID, null, Permission.RESERVATION_READ);
        assertTrue(d.allowed());
        org.junit.jupiter.api.Assertions.assertFalse(d.allHotels());
        org.junit.jupiter.api.Assertions.assertEquals(List.of(HOTEL_ID), d.hotelIds());

        var staffA = makeGrant(Role.HOTEL_STAFF, ScopeType.HOTEL, HOTEL_ID);
        var staffB = makeGrant(Role.HOTEL_STAFF, ScopeType.HOTEL, OTHER_HOTEL_ID);
        when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(staffA, staffB));
        d = accessService.check(USER_ID, ORG_ID, null, Permission.RESERVATION_REDEEM);
        org.junit.jupiter.api.Assertions.assertEquals(List.of(HOTEL_ID, OTHER_HOTEL_ID), d.hotelIds());

        var owner = makeGrant(Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, ORG_ID);
        when(accessQueryRepository.findActiveGrants(USER_ID, ORG_ID)).thenReturn(List.of(owner, staffA));
        d = accessService.check(USER_ID, ORG_ID, null, Permission.RESERVATION_READ);
        assertTrue(d.allHotels());
        org.junit.jupiter.api.Assertions.assertEquals(List.of(), d.hotelIds());
    }

    private RoleAssignment makeGrant(Role role, ScopeType scopeType, UUID scopeId) {
        return makeGrantWithBusinessType(role, scopeType, scopeId, BusinessType.HOTEL);
    }

    private RoleAssignment makeGrantWithBusinessType(Role role, ScopeType scopeType,
                                                      UUID scopeId, BusinessType businessType) {
        RoleAssignment grant = org.mockito.Mockito.mock(RoleAssignment.class);
        org.mockito.Mockito.when(grant.getRole()).thenReturn(role);
        org.mockito.Mockito.when(grant.getScopeType()).thenReturn(scopeType);
        org.mockito.Mockito.when(grant.getScopeId()).thenReturn(scopeId);

        var membership = org.mockito.Mockito.mock(com.waylo.authservice.domain.OrganizationMembership.class);
        var organization = org.mockito.Mockito.mock(com.waylo.authservice.domain.Organization.class);
        org.mockito.Mockito.lenient().when(organization.getId()).thenReturn(scopeId);
        org.mockito.Mockito.lenient().when(organization.getBusinessType()).thenReturn(businessType);
        org.mockito.Mockito.lenient().when(membership.getOrganization()).thenReturn(organization);
        org.mockito.Mockito.lenient().when(grant.getMembership()).thenReturn(membership);

        return grant;
    }
}
