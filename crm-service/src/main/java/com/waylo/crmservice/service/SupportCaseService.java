package com.waylo.crmservice.service;

import com.waylo.crmservice.client.AuthAccessClient;
import com.waylo.crmservice.client.HotelScope;
import com.waylo.crmservice.client.OrderClient;
import com.waylo.crmservice.domain.SupportCase;
import com.waylo.crmservice.domain.SupportMessage;
import com.waylo.crmservice.domain.SupportMessagePhoto;
import com.waylo.crmservice.dto.SupportDtos.OutcomeRequest;
import com.waylo.crmservice.dto.SupportDtos.PhotoResponse;
import com.waylo.crmservice.dto.SupportDtos.WaitingDisputes;
import com.waylo.crmservice.repository.SupportMessagePhotoRepository;
import org.springframework.web.multipart.MultipartFile;
import com.waylo.crmservice.dto.SupportDtos.CaseResponse;
import com.waylo.crmservice.dto.SupportDtos.OpenCaseRequest;
import com.waylo.crmservice.exception.AccessDeniedException;
import com.waylo.crmservice.exception.BusinessRuleException;
import com.waylo.crmservice.exception.InvalidRequestException;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.event.OutboxWriter;
import com.waylo.crmservice.event.SupportCaseUpdatedEvent;
import com.waylo.crmservice.exception.UpstreamUnavailableException;
import com.waylo.crmservice.repository.SupportCaseRepository;
import com.waylo.crmservice.repository.SupportMessageRepository;
import feign.FeignException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/** RM-36. Customers only ever touch cases of their own orders, partners only cases of their organization, admins all. */
@Service
public class SupportCaseService {

    public static final String PERMISSION = "RESERVATION_READ";

    public static final int MAX_OPEN_WITHOUT_ORDER = 5;

    private final SupportCaseRepository cases;
    private final SupportMessageRepository messages;
    private final OrderClient orderClient;
    private final AuthAccessClient accessClient;
    private final OutboxWriter outbox;
    private final SupportMessagePhotoRepository photos;
    private final com.waylo.crmservice.repository.CustomerRepository customers;

    /** D134: subject of the customer's objection to a car return record (frontend lib/car-return.ts OBJECTION_TOPIC). */
    public static final String DISPUTE_SUBJECT = "Araç iadesi ve hasar";
    /** D134: an open dispute older than this goes to the top of "Bekleyen işler". */
    public static final Duration DISPUTE_WAIT = Duration.ofDays(3);
    public static final long MAX_PHOTO_BYTES = 5L * 1024 * 1024;
    public static final int MAX_LOOSE_PHOTOS = 12;
    /** Sent and unsent together, like the 40 photos of a car return. */
    public static final int MAX_CASE_PHOTOS = 40;

    public SupportCaseService(SupportCaseRepository cases, SupportMessageRepository messages,
                              OrderClient orderClient, AuthAccessClient accessClient, OutboxWriter outbox,
                              SupportMessagePhotoRepository photos,
                              com.waylo.crmservice.repository.CustomerRepository customers) {
        this.customers = customers;
        this.photos = photos;
        this.outbox = outbox;
        this.cases = cases;
        this.messages = messages;
        this.orderClient = orderClient;
        this.accessClient = accessClient;
    }

    // ---- customer ----

    @Transactional
    public CaseResponse open(UUID customerId, OpenCaseRequest req) {
        boolean orderTopic = req.topic() != null && req.topic().needsOrder();
        if (orderTopic ? req.orderId() == null : (req.orderId() == null) == (req.topic() == null)) {
            throw new InvalidRequestException("SUPPORT_ORDER_OR_TOPIC", orderTopic
                    ? "Tarih değişikliği için siparişi seçin."
                    : "Bir sipariş ya da bir konu seçin, ikisini birden değil.");
        }
        if (req.orderId() == null) return openOnTopic(customerId, req);
        OrderClient.OrderDto order = loadOrder(req.orderId());
        if (order == null || !customerId.equals(order.customerId())) throw notFound("Order", req.orderId());
        List<OrderClient.ItemDto> items = order.items() == null ? List.of() : order.items();
        UUID supplier;
        UUID hotel;
        if (req.orderItemId() != null) {
            OrderClient.ItemDto it = items.stream().filter(i -> req.orderItemId().equals(i.orderItemId())).findFirst()
                    .orElseThrow(() -> notFound("OrderItem", req.orderItemId()));
            supplier = it.supplierOrganizationId();
            hotel = it.hotelId();
        } else {
            Set<UUID> suppliers = items.stream().map(OrderClient.ItemDto::supplierOrganizationId).filter(Objects::nonNull)
                    .collect(Collectors.toSet());
            supplier = suppliers.size() == 1 ? suppliers.iterator().next() : null;
            // D148: one hotel of that company in the order: the case belongs to that hotel
            Set<UUID> hotels = items.stream().filter(i -> supplier != null && supplier.equals(i.supplierOrganizationId()))
                    .map(OrderClient.ItemDto::hotelId).filter(Objects::nonNull).collect(Collectors.toSet());
            hotel = hotels.size() == 1 ? hotels.iterator().next() : null;
        }
        Instant now = Instant.now();
        SupportCase fresh = new SupportCase(customerId, req.orderId(), req.orderItemId(), supplier, req.topic(), req.subject().trim(), now);
        fresh.setHotelId(hotel);
        SupportCase c = cases.save(fresh);
        SupportMessage m = messages.save(new SupportMessage(c.getId(), SupportMessage.Role.CUSTOMER, customerId, req.message().trim(), now));
        emit(c, SupportCaseUpdatedEvent.Kind.CREATED, SupportCaseUpdatedEvent.AuthorRole.CUSTOMER);
        return CaseResponse.of(c, List.of(m));
    }

    /** Contract 11.1: belongs to Waylo alone (no supplier), at most 5 open ones per person. */
    private CaseResponse openOnTopic(UUID customerId, OpenCaseRequest req) {
        if (cases.countByCustomerIdAndOrderIdIsNullAndStatusNot(customerId, SupportCase.Status.CLOSED) >= MAX_OPEN_WITHOUT_ORDER) {
            throw new BusinessRuleException("SUPPORT_LIMIT", "Kapanmamış 5 talebiniz var. Yenisini açmadan önce birini kapatın.");
        }
        Instant now = Instant.now();
        SupportCase c = cases.save(SupportCase.onTopic(customerId, req.topic(), req.subject().trim(), now));
        SupportMessage m = messages.save(new SupportMessage(c.getId(), SupportMessage.Role.CUSTOMER, customerId, req.message().trim(), now));
        emit(c, SupportCaseUpdatedEvent.Kind.CREATED, SupportCaseUpdatedEvent.AuthorRole.CUSTOMER);
        return CaseResponse.of(c, List.of(m));
    }

    @Transactional(readOnly = true)
    public List<CaseResponse> listMine(UUID customerId) {
        return cases.findTop200ByCustomerIdOrderByCreatedAtDesc(customerId).stream().map(c -> CaseResponse.of(c, null)).toList();
    }

    @Transactional(readOnly = true)
    public CaseResponse getMine(UUID customerId, UUID caseId) {
        return detail(ownCase(customerId, caseId), false);
    }

    @Transactional
    public CaseResponse customerReply(UUID customerId, UUID caseId, String body) {
        return reply(ownCase(customerId, caseId), SupportMessage.Role.CUSTOMER, customerId, body, false);
    }

    @Transactional
    public CaseResponse closeMine(UUID customerId, UUID caseId) {
        return close(ownCase(customerId, caseId), null, false);
    }

    // ---- partner ----

    @Transactional(readOnly = true)
    public List<CaseResponse> listForOrganization(UUID userId, UUID organizationId) {
        HotelScope scope = requireOrganizationRead(userId, organizationId);
        // D148: a hotel employee sees the cases of his hotel only
        return (scope.all() ? cases.findTop200BySupplierOrganizationIdOrderByCreatedAtDesc(organizationId)
                : cases.findTop200BySupplierOrganizationIdAndHotelIdInOrderByCreatedAtDesc(organizationId, scope.queryHotels())).stream()
                .map(c -> CaseResponse.of(c, null)).toList();
    }

    @Transactional(readOnly = true)
    public CaseResponse getForOrganization(UUID userId, UUID organizationId, UUID caseId) {
        HotelScope scope = requireOrganizationRead(userId, organizationId);
        return detail(organizationCase(organizationId, caseId, scope), false);
    }

    @Transactional
    public CaseResponse partnerReply(UUID userId, UUID organizationId, UUID caseId, String body) {
        return partnerReply(userId, organizationId, caseId, body, List.of());
    }

    /**
     * D134: while Waylo waits for the company (companyAskedAt set), the company's message is its answer
     * (COMPANY_ANSWER) and may carry the photos it uploaded to the case before.
     */
    @Transactional
    public CaseResponse partnerReply(UUID userId, UUID organizationId, UUID caseId, String body, List<UUID> photoIds) {
        HotelScope scope = requireOrganizationRead(userId, organizationId);
        SupportCase c = organizationCase(organizationId, caseId, scope);
        Set<UUID> attach = photoIds == null ? Set.of() : Set.copyOf(photoIds);
        boolean answer = c.getCompanyAskedAt() != null;
        Instant now = Instant.now();
        c.onMessage(SupportMessage.Role.PARTNER, now);
        if (answer) c.companyAnswered(now);
        cases.save(c);
        SupportMessage m = messages.save(new SupportMessage(c.getId(), SupportMessage.Role.PARTNER, userId, body.trim(), now,
                answer ? SupportMessage.Kind.COMPANY_ANSWER : SupportMessage.Kind.MESSAGE, false));
        // one update, no photo bytes read; a foreign, unknown or already sent photo leaves the count short (rollback)
        if (!attach.isEmpty() && photos.attach(c.getId(), m.getId(), attach) != attach.size()) {
            throw new InvalidRequestException("SUPPORT_PHOTO_UNKNOWN", "Fotoğraflardan biri bu talebe ait değil.");
        }
        emit(c, SupportCaseUpdatedEvent.Kind.ANSWERED, SupportCaseUpdatedEvent.AuthorRole.PARTNER);
        return detail(c, false);
    }

    /** D134: a photo for the company's next answer. JPEG, PNG or WebP up to 5 MB, at most 12 unsent ones per case. */
    @Transactional
    public PhotoResponse partnerUploadPhoto(UUID userId, UUID organizationId, UUID caseId, MultipartFile file) {
        HotelScope scope = requireOrganizationRead(userId, organizationId);
        SupportCase c = organizationCase(organizationId, caseId, scope);
        if (c.getStatus() == SupportCase.Status.CLOSED) throw new BusinessRuleException("CASE_CLOSED", "This support case is closed");
        if (file == null || file.isEmpty()) throw new InvalidRequestException("SUPPORT_PHOTO_EMPTY", "Bir fotoğraf seçin.");
        if (file.getSize() > MAX_PHOTO_BYTES) throw new InvalidRequestException("SUPPORT_PHOTO_SIZE", "Fotoğraf en çok 5 MB olabilir.");
        if (photos.countByCaseIdAndMessageIdIsNull(c.getId()) >= MAX_LOOSE_PHOTOS) {
            throw new InvalidRequestException("SUPPORT_PHOTO_COUNT", "Önce yüklediğiniz fotoğraflarla yanıtı gönderin.");
        }
        if (photos.countByCaseId(c.getId()) >= MAX_CASE_PHOTOS) {
            throw new BusinessRuleException("SUPPORT_PHOTO_LIMIT", "Bu talebe en çok " + MAX_CASE_PHOTOS + " fotoğraf eklenebilir.");
        }
        String name = file.getOriginalFilename() == null || file.getOriginalFilename().isBlank() ? "foto" : file.getOriginalFilename().trim();
        if (name.length() > 200) name = name.substring(name.length() - 200);
        byte[] content;
        try {
            content = file.getBytes();
        } catch (IOException e) {
            throw new InvalidRequestException("SUPPORT_PHOTO_READ", "Fotoğraf okunamadı.");
        }
        // same rule as the car return photos: the type from the first bytes (the header is only what the browser says),
        // then EXIF/GPS and the like removed
        String type = photoType(content);
        if (type == null) throw new InvalidRequestException("SUPPORT_PHOTO_TYPE", "Yalnız JPEG ya da PNG fotoğraf yükleyin.");
        content = com.waylo.crmservice.rules.PhotoMetadata.strip(content, type);
        SupportMessagePhoto p = photos.save(new SupportMessagePhoto(c.getId(), userId, name, type, content, Instant.now()));
        return new PhotoResponse(p.getId(), p.getFileName(), p.getContentType(), p.getSizeBytes());
    }

    /** JPEG or PNG by magic bytes (car-rental DocumentFiles.detectContentType), else null. */
    static String photoType(byte[] c) {
        if (c.length >= 4 && (c[0] & 0xFF) == 0x89 && c[1] == 0x50 && c[2] == 0x4E && c[3] == 0x47) return "image/png";
        if (c.length >= 3 && (c[0] & 0xFF) == 0xFF && (c[1] & 0xFF) == 0xD8 && (c[2] & 0xFF) == 0xFF) return "image/jpeg";
        return null;
    }

    /** A photo of a sent message, for every party that sees the case; the company also sees its own unsent ones. */
    @Transactional(readOnly = true)
    public SupportMessagePhoto photoForOrganization(UUID userId, UUID organizationId, UUID caseId, UUID photoId) {
        HotelScope scope = requireOrganizationRead(userId, organizationId);
        SupportCase c = organizationCase(organizationId, caseId, scope);
        return photos.findById(photoId).filter(p -> p.getCaseId().equals(c.getId())).orElseThrow(() -> notFound("SupportPhoto", photoId));
    }

    @Transactional(readOnly = true)
    public SupportMessagePhoto photoForCustomer(UUID customerId, UUID caseId, UUID photoId) {
        SupportCase c = ownCase(customerId, caseId);
        return sentPhoto(c, photoId);
    }

    @Transactional(readOnly = true)
    public SupportMessagePhoto photoForAdmin(UUID caseId, UUID photoId) {
        return sentPhoto(anyCase(caseId), photoId);
    }

    private SupportMessagePhoto sentPhoto(SupportCase c, UUID photoId) {
        return photos.findById(photoId).filter(p -> p.getCaseId().equals(c.getId()) && p.getMessageId() != null)
                .orElseThrow(() -> notFound("SupportPhoto", photoId));
    }

    // ---- admin (role checked by the controller) ----

    /** One page, last moved first (D152 (4): a company answer brings the case back on top), stable tie break; open = OPEN and ANSWERED. */
    public record CasePage(List<CaseResponse> items, long total) { }

    @Transactional(readOnly = true)
    public CasePage page(SupportCase.Status status, boolean open, int page, int size) {
        java.util.Collection<SupportCase.Status> statuses = status != null ? List.of(status)
                : open ? List.of(SupportCase.Status.OPEN, SupportCase.Status.ANSWERED) : List.of(SupportCase.Status.values());
        var p = cases.findByStatusIn(statuses, org.springframework.data.domain.PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100),
                org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "updatedAt", "id")));
        return new CasePage(p.getContent().stream().map(c -> CaseResponse.of(c, null)).toList(), p.getTotalElements());
    }

    @Transactional(readOnly = true)
    public List<CaseResponse> listAll(SupportCase.Status status) {
        List<SupportCase> list = status == null ? cases.findTop200ByOrderByCreatedAtDesc()
                : cases.findTop200ByStatusOrderByCreatedAtDesc(status);
        return list.stream().map(c -> CaseResponse.of(c, null)).toList();
    }

    @Transactional(readOnly = true)
    public CaseResponse getAny(UUID caseId) {
        return detail(anyCase(caseId), true);
    }

    @Transactional
    public CaseResponse adminReply(UUID adminId, UUID caseId, String body) {
        return adminReply(adminId, caseId, body, false);
    }

    /** internal: a Waylo-only remark. It changes no status, sends no mail and neither the customer nor the company sees it. */
    @Transactional
    public CaseResponse adminReply(UUID adminId, UUID caseId, String body, boolean internal) {
        SupportCase c = anyCase(caseId);
        if (!internal) return reply(c, SupportMessage.Role.ADMIN, adminId, body, true);
        if (c.getStatus() == SupportCase.Status.CLOSED) throw new BusinessRuleException("CASE_CLOSED", "This support case is closed");
        messages.save(new SupportMessage(c.getId(), SupportMessage.Role.ADMIN, adminId, body.trim(), Instant.now(),
                SupportMessage.Kind.MESSAGE, true));
        return detail(c, true);
    }

    /**
     * D134 "Firmaya sor": Waylo asks the company of the order. The customer sees the question in the case; the company
     * gets a mail and the case shows "Waylo yanıtınızı bekliyor" until it answers.
     */
    @Transactional
    public CaseResponse adminAskCompany(UUID adminId, UUID caseId, String body) {
        SupportCase c = anyCase(caseId);
        if (c.getStatus() == SupportCase.Status.CLOSED) throw new BusinessRuleException("CASE_CLOSED", "This support case is closed");
        if (c.getSupplierOrganizationId() == null) {
            throw new BusinessRuleException("SUPPORT_NO_COMPANY", "Bu talepte sorulacak bir firma yok.");
        }
        Instant now = Instant.now();
        c.onMessage(SupportMessage.Role.ADMIN, now);
        c.askCompany(now);
        cases.save(c);
        messages.save(new SupportMessage(c.getId(), SupportMessage.Role.ADMIN, adminId, body.trim(), now,
                SupportMessage.Kind.COMPANY_QUESTION, false));
        emit(c, SupportCaseUpdatedEvent.Kind.COMPANY_QUESTION, SupportCaseUpdatedEvent.AuthorRole.ADMIN);
        return detail(c, true);
    }

    /** D134: the outcome of a dispute, shown to the customer and the company. Information only: Waylo moves no money. */
    @Transactional
    public CaseResponse adminDecide(UUID adminId, UUID caseId, OutcomeRequest req) {
        SupportCase c = anyCase(caseId);
        if (c.getOrderId() == null) throw new BusinessRuleException("SUPPORT_NO_ORDER", "Sonuç yalnız bir siparişin talebine yazılır.");
        if (c.getStatus() == SupportCase.Status.CLOSED) throw new BusinessRuleException("CASE_CLOSED", "This support case is closed");
        boolean settled = req.outcome() == SupportCase.Outcome.SETTLED;
        if (settled && req.amount() == null) {
            throw new InvalidRequestException("SUPPORT_OUTCOME_AMOUNT", "Uzlaşılan tutarı yazın (tutar yoksa 0).");
        }
        String currency = req.amount() == null ? null : req.currency() == null ? "TRY" : req.currency().toUpperCase(java.util.Locale.ROOT);
        c.decide(req.outcome(), req.amount(), currency, req.reason().trim(), adminId, Instant.now());
        cases.save(c);
        emit(c, SupportCaseUpdatedEvent.Kind.DECIDED, SupportCaseUpdatedEvent.AuthorRole.ADMIN);
        return detail(c, true);
    }

    /** D134 "Bekleyen işler": open car return disputes without an outcome, older than three days. */
    @Transactional(readOnly = true)
    public WaitingDisputes waitingDisputes(Instant now) {
        Instant limit = now.minus(DISPUTE_WAIT);
        List<SupportCase> old = cases.findTop50BySubjectAndOrderIdIsNotNullAndOutcomeIsNullAndStatusNotOrderByCreatedAtAsc(
                DISPUTE_SUBJECT, SupportCase.Status.CLOSED).stream().filter(c -> c.getCreatedAt().isBefore(limit)).toList();
        return new WaitingDisputes(old.size(), old.isEmpty() ? null : old.get(0).getCreatedAt(),
                old.stream().map(SupportCase::getId).toList());
    }

    @Transactional
    public CaseResponse adminClose(UUID caseId) {
        return close(anyCase(caseId), SupportCaseUpdatedEvent.AuthorRole.ADMIN, true);
    }

    // ---- internals ----

    private CaseResponse reply(SupportCase c, SupportMessage.Role role, UUID authorId, String body, boolean admin) {
        Instant now = Instant.now();
        c.onMessage(role, now);   // throws CASE_CLOSED
        cases.save(c);
        messages.save(new SupportMessage(c.getId(), role, authorId, body.trim(), now));
        if (role != SupportMessage.Role.CUSTOMER) {
            emit(c, SupportCaseUpdatedEvent.Kind.ANSWERED, SupportCaseUpdatedEvent.AuthorRole.valueOf(role.name()));
        } else {
            emit(c, SupportCaseUpdatedEvent.Kind.CUSTOMER_MESSAGE, SupportCaseUpdatedEvent.AuthorRole.CUSTOMER);
        }
        return detail(c, admin);
    }

    /** adminRole is null for the customer's own close, which sends no e-mail. */
    private CaseResponse close(SupportCase c, SupportCaseUpdatedEvent.AuthorRole adminRole, boolean admin) {
        boolean wasOpen = c.getStatus() != SupportCase.Status.CLOSED;
        c.close(Instant.now());
        cases.save(c);
        if (adminRole != null && wasOpen) emit(c, SupportCaseUpdatedEvent.Kind.CLOSED, adminRole);
        return detail(c, admin);
    }

    /** Same transaction as the message/close (RM-36 e-mail via outbox). */
    private void emit(SupportCase c, SupportCaseUpdatedEvent.Kind kind, SupportCaseUpdatedEvent.AuthorRole role) {
        outbox.write("SUPPORT_CASE", c.getId().toString(), "support-events", c.getId().toString(),
                new SupportCaseUpdatedEvent(c.getId(), c.getCustomerId(), c.getOrderId(), c.getSubject(), kind, role,
                        c.getSupplierOrganizationId(), c.getTopic() == null ? null : c.getTopic().name()));
    }

    /** waylo: true for Waylo's own view; the customer and the company never see internal remarks. */
    private CaseResponse detail(SupportCase c, boolean waylo) {
        List<SupportMessage> all = messages.findByCaseIdOrderByCreatedAtAsc(c.getId());
        List<SupportMessage> shown = waylo ? all : all.stream().filter(m -> !m.isInternal()).toList();
        Map<UUID, List<UUID>> byMessage = photos.findSentRefs(c.getId()).stream()
                .collect(Collectors.groupingBy(SupportMessagePhotoRepository.PhotoRef::getMessageId,
                        Collectors.mapping(SupportMessagePhotoRepository.PhotoRef::getId, Collectors.toList())));
        CaseResponse r = CaseResponse.of(c, shown, byMessage);
        return customers == null ? r
                : r.withCustomerWrittenOnly(customers.findById(c.getCustomerId()).map(com.waylo.crmservice.domain.Customer::isWrittenOnly).orElse(false));
    }

    /** Foreign and unknown cases are indistinguishable (404). */
    private SupportCase ownCase(UUID customerId, UUID caseId) {
        return cases.findById(caseId).filter(c -> c.getCustomerId().equals(customerId)).orElseThrow(() -> notFound("SupportCase", caseId));
    }

    private SupportCase organizationCase(UUID organizationId, UUID caseId, HotelScope scope) {
        return cases.findById(caseId).filter(c -> organizationId.equals(c.getSupplierOrganizationId()) && scope.covers(c.getHotelId()))
                .orElseThrow(() -> notFound("SupportCase", caseId));
    }

    private SupportCase anyCase(UUID caseId) {
        return cases.findById(caseId).orElseThrow(() -> notFound("SupportCase", caseId));
    }

    private HotelScope requireOrganizationRead(UUID userId, UUID organizationId) {
        AuthAccessClient.AccessDecision d;
        try {
            d = accessClient.check(userId, organizationId, PERMISSION);
        } catch (FeignException e) {
            throw new UpstreamUnavailableException("Access check unavailable");
        }
        if (d == null || !d.allowed()) throw new AccessDeniedException("Not allowed to access support cases of this organization");
        return HotelScope.of(d);
    }

    private OrderClient.OrderDto loadOrder(UUID orderId) {
        try {
            OrderClient.Envelope<OrderClient.OrderDto> env = orderClient.getOrder(orderId);
            return env == null ? null : env.data();
        } catch (FeignException.NotFound e) {
            return null;
        } catch (FeignException e) {
            throw new UpstreamUnavailableException("Order service unavailable");
        }
    }

    private static ResourceNotFoundException notFound(String what, UUID id) {
        return new ResourceNotFoundException(what, "id", id);
    }
}
