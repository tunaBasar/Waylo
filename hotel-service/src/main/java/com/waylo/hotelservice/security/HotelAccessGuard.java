package com.waylo.hotelservice.security;

import com.waylo.hotelservice.client.AccessDecision;
import com.waylo.hotelservice.client.AuthAccessClient;
import com.waylo.hotelservice.domain.Hotel;
import com.waylo.hotelservice.domain.PublicationStatus;
import com.waylo.hotelservice.exception.AccessDeniedException;
import com.waylo.hotelservice.exception.AuthenticationRequiredException;
import com.waylo.hotelservice.exception.AuthorizationUnavailableException;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.repository.HotelRepository;
import com.waylo.hotelservice.tenant.TenantContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.UUID;

@Component
public class HotelAccessGuard {

    private static final Logger log = LoggerFactory.getLogger(HotelAccessGuard.class);

    private final AuthAccessClient authAccessClient;
    private final HotelRepository hotelRepository;

    public HotelAccessGuard(AuthAccessClient authAccessClient, HotelRepository hotelRepository) {
        this.authAccessClient = authAccessClient;
        this.hotelRepository = hotelRepository;
    }

    public void requireCreate(UUID userId, UUID organizationId) {
        check(userId, organizationId, null, "HOTEL_CREATE");
    }

    public void requireHotelManage(UUID userId, UUID hotelId) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel", "id", hotelId));

        check(userId, hotel.getOrganizationId(), hotelId, "HOTEL_MANAGE");
    }

    /** Reservations of the hotel (orders, own sales): owner, hotel owner, manager and staff (RESERVATION_READ). */
    public void requireReservationRead(UUID userId, UUID hotelId) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel", "id", hotelId));

        check(userId, hotel.getOrganizationId(), hotelId, "RESERVATION_READ");
    }

    /** Reception work on the hotel's bookings (scan, own sale guest details): owner, hotel owner, manager and staff. */
    public void requireReservationRedeem(UUID userId, UUID hotelId) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel", "id", hotelId));

        check(userId, hotel.getOrganizationId(), hotelId, "RESERVATION_REDEEM");
    }

    /**
     * ORG-SUSPEND: an own sale is a new sale, not service to a paying guest. auth lets the staff of a suspended company
     * redeem (serve paid bookings), so the own sale also needs an ACTIVE company (403 ORGANIZATION_SUSPENDED, fail closed).
     */
    public void requireOwnSale(UUID userId, UUID hotelId) {
        requireReservationRedeem(userId, hotelId);
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel", "id", hotelId));
        if (!orgIsActive(hotel.getOrganizationId())) {
            throw new AccessDeniedException("İşletmeniz askıya alındı: yeni satış kaydedilemez, ödenmiş rezervasyonlara hizmet sürer.", "ORGANIZATION_SUSPENDED");
        }
    }

    public void requireRoomManage(UUID userId, UUID hotelId) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel", "id", hotelId));

        check(userId, hotel.getOrganizationId(), hotelId, "ROOM_MANAGE");
    }

    /** True for ADMIN or any active member of the organization. Fails closed (false) on missing identity or auth outage. */
    public boolean canReadOrganization(UUID userId, String role, UUID organizationId) {
        return canReadHotel(userId, role, organizationId, null);
    }

    /**
     * authz 01.01: like {@link #canReadOrganization} for one hotel: a hotel role of the company reads only its own hotels
     * (D148 scope of auth's answer; an old answer lets only the organization-wide roles through).
     */
    public boolean canReadHotel(UUID userId, String role, UUID organizationId, UUID hotelId) {
        AccessDecision d = readDecision(userId, role, organizationId);
        return d != null && d.covers(hotelId);
    }

    /** auth's HOTEL_READ answer for the organization, ADMIN sees all; null when not allowed or auth is down (fail closed). */
    public AccessDecision readDecision(UUID userId, String role, UUID organizationId) {
        if ("ADMIN".equals(role)) {
            return new AccessDecision(true, List.of("ADMIN"), true, List.of());
        }
        if (userId == null || organizationId == null) {
            return null;
        }
        try {
            AccessDecision decision = authAccessClient.check(userId, organizationId, null, "HOTEL_READ");
            if (decision == null || !decision.allowed()) return null;
            TenantContext.authorizePartner(organizationId);
            return decision;
        } catch (RuntimeException e) {
            log.warn("Authorization service unavailable for userId={}, permission=HOTEL_READ", userId);
            return null;
        }
    }

    /**
     * Read gate for anonymous child reads (room types, rate plans, rooms, reviews): a hotel that is not in the
     * public projection is 404 unless the caller is ADMIN or a member of its organization. Fails closed.
     */
    public void requireReadable(UUID userId, String role, UUID hotelId) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel", "id", hotelId));
        if (hotel.getPublicationStatus() == PublicationStatus.PUBLISHED && hotel.isActive()
                && orgIsActive(hotel.getOrganizationId())) {
            return;
        }
        if (!canReadHotel(userId, role, hotel.getOrganizationId(), hotelId)) {
            throw new ResourceNotFoundException("Hotel", "id", hotelId);
        }
    }

    private boolean orgIsActive(UUID organizationId) {
        try {
            List<UUID> active = authAccessClient.activeOrganizationIds();
            return active != null && active.contains(organizationId);
        } catch (RuntimeException e) {
            log.warn("Active organization lookup failed, treating hotel as not public");
            return false;
        }
    }

    private void check(UUID userId, UUID organizationId, UUID hotelId, String permission) {
        if (userId == null) {
            throw new AuthenticationRequiredException("Authentication required");
        }

        AccessDecision decision;
        try {
            decision = authAccessClient.check(userId, organizationId, hotelId, permission);
        } catch (RuntimeException e) {
            log.warn("Authorization service unavailable for userId={}, permission={}", userId, permission);
            throw new AuthorizationUnavailableException("Authorization service unavailable");
        }

        // authz 01.01: auth allows a hotel role of the company for any hotel and names the hotels it covers (D148);
        // a hotel outside them is refused here (staff of hotel A read and wrote the own sales of hotel B)
        if (decision == null || !decision.allowed() || !decision.covers(hotelId)) {
            throw new AccessDeniedException("Not allowed to perform this action");
        }
        // RM-14: subsequent transactions in this request run in RLS partner mode scoped to this organization.
        TenantContext.authorizePartner(organizationId);
    }
}
