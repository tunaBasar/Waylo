package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.domain.CustomerInvoiceProfile;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderInvoice;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.dto.InvoiceDtos.InvoiceRequest;
import com.waylo.packagebookingservice.dto.InvoiceDtos.InvoiceResponse;
import com.waylo.packagebookingservice.dto.InvoiceDtos.ProfileResponse;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.AuthorizationUnavailableException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.CustomerInvoiceProfileRepository;
import com.waylo.packagebookingservice.repository.OrderInvoiceRepository;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.tenant.TenantContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 7.1 "Fatura: Bireysel / Kurumsal". The customer sets the invoice data of an own PENDING order
 * (a snapshot, frozen once the order is no longer PENDING) and may save the company data for the next order. The seller
 * company reads it only for a paid order that contains one of its items. Values are never logged.
 */
@Service
public class OrderInvoiceService {

    private final OrderRepository orders;
    private final OrderItemRepository items;
    private final OrderInvoiceRepository invoices;
    private final CustomerInvoiceProfileRepository profiles;
    private final AuthAccessClient accessClient;
    private final Clock clock;

    public OrderInvoiceService(OrderRepository orders, OrderItemRepository items, OrderInvoiceRepository invoices,
                               CustomerInvoiceProfileRepository profiles, AuthAccessClient accessClient, Clock clock) {
        this.orders = orders;
        this.items = items;
        this.invoices = invoices;
        this.profiles = profiles;
        this.accessClient = accessClient;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public InvoiceResponse getOwn(UUID userId, UUID orderId) {
        Order order = ownOrder(userId, orderId);
        return response(order);
    }

    @Transactional
    public InvoiceResponse putOwn(UUID userId, UUID orderId, InvoiceRequest req) {
        Order order = ownOrder(userId, orderId);
        if (order.getStatus() != OrderStatus.PENDING) {
            throw new BusinessRuleException("INVOICE_LOCKED", "Bu siparişin fatura bilgisi artık değiştirilemez.");
        }
        if (req == null || req.kind() == null) throw invalid("kind");
        Instant now = clock.instant();
        OrderInvoice inv = invoices.findById(orderId).orElseGet(() -> new OrderInvoice(orderId, userId, now));
        if (OrderInvoice.Kind.PERSONAL.name().equals(req.kind())) {
            inv.personal(now);
        } else if (OrderInvoice.Kind.COMPANY.name().equals(req.kind())) {
            String title = InvoiceRules.trim(req.title());
            String office = InvoiceRules.trim(req.taxOffice());
            String number = InvoiceRules.normalizeTaxNumber(req.taxNumber());
            String address = InvoiceRules.trim(req.address());
            String email = InvoiceRules.lowerEmail(req.email());
            String wrong = InvoiceRules.firstInvalidField(title, office, number, address, email);
            if (wrong != null) throw invalid(wrong);
            inv.company(title, office, number, address, email, now);
            if (Boolean.TRUE.equals(req.saveForNext())) {
                CustomerInvoiceProfile p = profiles.findById(userId).orElseGet(() -> new CustomerInvoiceProfile(userId));
                p.update(title, office, number, address, email, now);
                profiles.save(p);
            }
        } else {
            throw invalid("kind");
        }
        invoices.save(inv);
        // COMPANY-CUSTOMERS-CONTRACT 3.1: the next order starts with the kind used last.
        profiles.findById(userId).ifPresent(p -> { p.setLastKind(req.kind()); profiles.save(p); });
        return InvoiceResponse.of(inv, false);
    }

    /** The saved company data, empty when none. */
    @Transactional(readOnly = true)
    public Optional<ProfileResponse> profile(UUID userId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        return profiles.findById(userId).map(ProfileResponse::of);
    }

    @Transactional
    public void deleteProfile(UUID userId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        profiles.deleteById(userId);
    }

    /** "Şirket bilgilerim": set the saved company data without an order; accountingEmail is optional. */
    @Transactional
    public ProfileResponse putProfile(UUID userId, com.waylo.packagebookingservice.dto.InvoiceDtos.ProfileRequest req) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        if (req == null) throw invalid("title");
        String title = InvoiceRules.trim(req.title());
        String office = InvoiceRules.trim(req.taxOffice());
        String number = InvoiceRules.normalizeTaxNumber(req.taxNumber());
        String address = InvoiceRules.trim(req.address());
        String email = InvoiceRules.lowerEmail(req.email());
        String wrong = InvoiceRules.firstInvalidField(title, office, number, address, email);
        if (wrong != null) throw invalid(wrong);
        String accounting = InvoiceRules.lowerEmail(req.accountingEmail());
        if (accounting != null && !InvoiceRules.validEmail(accounting)) {
            throw new BusinessRuleException("INVOICE_INVALID", "Muhasebe e-posta adresi geçerli değil.", Map.of("field", "accountingEmail"));
        }
        CustomerInvoiceProfile p = profiles.findById(userId).orElseGet(() -> new CustomerInvoiceProfile(userId));
        p.update(title, office, number, address, email, clock.instant());
        p.setAccountingEmail(accounting);
        profiles.save(p);
        return ProfileResponse.of(p);
    }

    /** Seller view: only through an own item of a paid order. Unknown, foreign and unpaid are the same 404. */
    @Transactional(readOnly = true)
    public InvoiceResponse forPartnerItem(UUID userId, UUID organizationId, UUID orderItemId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        com.waylo.packagebookingservice.client.HotelScope scope = requireReservationRead(userId, organizationId);
        requireInvoiceRead(userId, organizationId);
        OrderItem item = items.findById(orderItemId)
                .filter(i -> organizationId.equals(i.getSupplierOrganizationId()) && scope.covers(i.getHotelId())) // D148
                .orElseThrow(() -> new ResourceNotFoundException("OrderInvoice", "orderItemId", orderItemId));
        Order order = orders.findById(item.getOrderId())
                .filter(OrderInvoiceService::paid)
                .orElseThrow(() -> new ResourceNotFoundException("OrderInvoice", "orderItemId", orderItemId));
        return response(order);
    }

    /** Service read (order mail, booking document): the snapshot of any order. */
    @Transactional(readOnly = true)
    public InvoiceResponse forService(UUID orderId) {
        Order order = orders.findById(orderId).orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
        return response(order);
    }

    static boolean paid(Order o) {
        return o.getPaidAt() != null || o.getStatus() == OrderStatus.CONFIRMED;
    }

    private InvoiceResponse response(Order order) {
        boolean locked = order.getStatus() != OrderStatus.PENDING;
        return invoices.findById(order.getId()).map(i -> InvoiceResponse.of(i, locked))
                .orElseGet(() -> InvoiceResponse.personal(order.getId(), locked));
    }

    /** Own orders only (a split participant does not set the invoice). Foreign and unknown are the same 404. */
    private Order ownOrder(UUID userId, UUID orderId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        return orders.findById(orderId).filter(o -> userId.equals(o.getCustomerId()))
                .orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
    }

    private com.waylo.packagebookingservice.client.HotelScope requireReservationRead(UUID userId, UUID organizationId) {
        AuthAccessClient.AccessDecision decision;
        try {
            decision = accessClient.check(userId, organizationId, "RESERVATION_READ");
        } catch (RuntimeException e) {
            throw new AuthorizationUnavailableException("Authorization service unavailable");
        }
        if (decision == null || !decision.allowed()) {
            throw new AccessDeniedException("Not allowed to view reservations of this organization");
        }
        TenantContext.authorizePartner(organizationId);
        return com.waylo.packagebookingservice.client.HotelScope.of(decision);
    }

    /**
     * s4 01.01.2027: the customer's invoice data (tax number, address) is for the one who issues the invoice. FINANCE_READ:
     * organization owner, hotel owner, hotel manager. The "Çalışan" (ORGANIZATION_STAFF) and the reception (HOTEL_STAFF)
     * read the reservations, not the invoice data.
     */
    private void requireInvoiceRead(UUID userId, UUID organizationId) {
        AuthAccessClient.AccessDecision decision;
        try {
            decision = accessClient.check(userId, organizationId, "FINANCE_READ");
        } catch (RuntimeException e) {
            throw new AuthorizationUnavailableException("Authorization service unavailable");
        }
        if (decision == null || !decision.allowed()) {
            throw new AccessDeniedException("Only the owner or the manager sees the invoice data of an order");
        }
    }

    private static BusinessRuleException invalid(String field) {
        return new BusinessRuleException("INVOICE_INVALID", InvoiceRules.message(field), Map.of("field", field));
    }
}
