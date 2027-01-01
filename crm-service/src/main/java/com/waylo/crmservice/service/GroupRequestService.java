package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.GroupOffer;
import com.waylo.crmservice.domain.GroupOfferLine;
import com.waylo.crmservice.domain.GroupOfferDetails;
import com.waylo.crmservice.domain.GroupRequest;
import com.waylo.crmservice.domain.GroupRequestExtra;
import com.waylo.crmservice.domain.GroupRequestMessage;
import com.waylo.crmservice.dto.GroupDtos;
import com.waylo.crmservice.dto.GroupDtos.MessageRequest;
import com.waylo.crmservice.dto.GroupDtos.MessageResponse;
import com.waylo.crmservice.repository.GroupRequestMessageRepository;
import com.waylo.crmservice.dto.GroupDtos.CreateRequest;
import com.waylo.crmservice.dto.GroupDtos.OfferLineRequest;
import com.waylo.crmservice.dto.GroupDtos.OfferRequest;
import com.waylo.crmservice.dto.GroupDtos.OfferResponse;
import com.waylo.crmservice.dto.GroupDtos.RequestResponse;
import com.waylo.crmservice.dto.GroupDtos.WaitingResponse;
import com.waylo.crmservice.event.GroupRequestUpdatedEvent;
import com.waylo.crmservice.event.OutboxWriter;
import com.waylo.crmservice.exception.GroupRequestException;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.repository.GroupOfferRepository;
import com.waylo.crmservice.repository.GroupPassengerRepository;
import com.waylo.crmservice.repository.GroupRequestRepository;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * DECISIONS-3112-CONTRACT 7.2/7.3 group requests and offers. Customers touch only their own requests (foreign is 404),
 * operations (ADMIN, checked by the controller) all. An offer moves no money: accepting only records the decision, the
 * payment is arranged by operations. An expired offer cannot be accepted, a second accept changes nothing.
 */
@Service
public class GroupRequestService {

    public static final Set<String> NEEDS = Set.of("HOTEL", "BUS", "FLIGHT", "CAR", "TOUR");
    public static final int MAX_OPEN_PER_CUSTOMER = 10;
    static final Set<GroupRequest.Status> OPEN = EnumSet.of(GroupRequest.Status.NEW, GroupRequest.Status.IN_REVIEW, GroupRequest.Status.OFFERED);
    static final Set<GroupRequest.Status> WAITING = EnumSet.of(GroupRequest.Status.NEW, GroupRequest.Status.IN_REVIEW);
    private static final String TOPIC = "group-request-events";

    private final GroupRequestRepository requests;
    private final GroupOfferRepository offers;
    private final GroupPassengerRepository passengers;
    private final OutboxWriter outbox;
    private final GroupClock clock;
    private final GroupRequestMessageRepository messages;

    public GroupRequestService(GroupRequestRepository requests, GroupOfferRepository offers, GroupPassengerRepository passengers,
                               OutboxWriter outbox, GroupClock clock, GroupRequestMessageRepository messages) {
        this.requests = requests;
        this.offers = offers;
        this.passengers = passengers;
        this.outbox = outbox;
        this.clock = clock;
        this.messages = messages;
    }

    // ---- customer ----

    @Transactional
    public RequestResponse create(UUID customerId, CreateRequest req) {
        if (req == null) throw GroupRequestException.invalid(null, "Talep bilgileri eksik.");
        if (requests.countByCustomerIdAndStatusIn(customerId, OPEN) >= MAX_OPEN_PER_CUSTOMER) {
            throw GroupRequestException.conflict("GROUP_REQUEST_LIMIT", "Yanıt bekleyen " + MAX_OPEN_PER_CUSTOMER
                    + " talebiniz var. Yenisini göndermeden önce birinin sonuçlanmasını bekleyin.");
        }
        LocalDate today = clock.today();
        GroupRequest.OrganizationKind kind = parse(GroupRequest.OrganizationKind.class, req.organizationKind(), "organizationKind",
                "Kurum türünü seçin.");
        String orgName = text(req.organizationName(), 2, 150, true, "organizationName", "Kurum adını yazın (2 ile 150 karakter).");
        if (req.needs() == null || req.needs().isEmpty()) throw GroupRequestException.invalid("needs", "En az bir ihtiyaç seçin.");
        Set<String> needs = new LinkedHashSet<>();
        for (String n : req.needs()) {
            String v = n == null ? "" : n.trim().toUpperCase(Locale.ROOT);
            if (!NEEDS.contains(v)) throw GroupRequestException.invalid("needs", "İhtiyaç listesinde geçersiz bir seçim var.");
            needs.add(v);
        }
        String origin = text(req.origin(), 2, 100, false, "origin", "Nereden alanı 2 ile 100 karakter olmalı.");
        String destination = text(req.destination(), 2, 100, true, "destination", "Nereye gideceğinizi yazın.");
        if (req.startDate() == null || req.startDate().isBefore(today)) {
            throw GroupRequestException.invalid("startDate", "Başlangıç tarihi bugün ya da sonrası olmalı.");
        }
        if (req.startDate().isAfter(today.plusYears(2))) throw GroupRequestException.invalid("startDate", "En fazla iki yıl sonrası için talep gönderebilirsiniz.");
        if (req.endDate() == null || req.endDate().isBefore(req.startDate())) {
            throw GroupRequestException.invalid("endDate", "Bitiş tarihi başlangıçtan önce olamaz.");
        }
        if (req.endDate().isAfter(req.startDate().plusDays(90))) throw GroupRequestException.invalid("endDate", "Seyahat en fazla 90 gün sürebilir.");
        GroupRequest.Flexibility flex = req.flexibility() == null || req.flexibility().isBlank() ? GroupRequest.Flexibility.EXACT
                : parse(GroupRequest.Flexibility.class, req.flexibility(), "flexibility", "Tarih esnekliğini seçin.");
        int adults = req.adults() == null ? 0 : req.adults();
        if (adults < 1 || adults > 2000) throw GroupRequestException.invalid("adults", "Yetişkin sayısı 1 ile 2000 arasında olmalı.");
        List<Integer> ages = req.childrenAges() == null ? List.of() : req.childrenAges();
        if (ages.size() > 500) throw GroupRequestException.invalid("childrenAges", "En fazla 500 çocuk yazabilirsiniz.");
        for (Integer a : ages) {
            if (a == null || a < 0 || a > 17) throw GroupRequestException.invalid("childrenAges", "Her çocuğun yaşı 0 ile 17 arasında olmalı.");
        }
        GroupRequestExtra extra = GroupOfferRules.extra(req.institution(), req.ageGroups(), adults, ages.size());
        int wheelchair = req.wheelchairUsers() == null ? 0 : req.wheelchairUsers();
        int everybody = adults + ages.size() + extra.groupChildren() + (extra.getSeniors() == null ? 0 : extra.getSeniors());
        if (wheelchair < 0 || wheelchair > everybody) {
            throw GroupRequestException.invalid("wheelchairUsers", "Tekerlekli sandalye kullanan kişi sayısı grup sayısını aşamaz.");
        }
        String special = text(req.specialNeeds(), 0, 1000, false, "specialNeeds", "Diğer ihtiyaçlar en fazla 1000 karakter olabilir.");
        Integer rooms = req.rooms();
        if (rooms != null && (rooms < 1 || rooms > 1000)) throw GroupRequestException.invalid("rooms", "Oda sayısı 1 ile 1000 arasında olmalı.");
        String budget = text(req.budget(), 0, 100, false, "budget", "Bütçe en fazla 100 karakter olabilir.");
        String note = text(req.note(), 0, 2000, false, "note", "Not en fazla 2000 karakter olabilir.");
        String contactName = text(req.contactName(), 2, 120, true, "contactName", "İletişim kurulacak kişinin adını yazın.");
        String phone = req.contactPhone() == null ? "" : req.contactPhone().replaceAll("[\\s()\\-.]", "");
        if (!phone.matches("^\\+?[0-9]{10,15}$")) throw GroupRequestException.invalid("contactPhone", "Telefon numarası geçerli değil.");
        String email = req.contactEmail() == null ? "" : req.contactEmail().trim().toLowerCase(Locale.ROOT);
        if (email.length() > 254 || !email.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")) {
            throw GroupRequestException.invalid("contactEmail", "Geçerli bir e-posta adresi yazın.");
        }
        Instant now = clock.now();
        GroupRequest r = new GroupRequest(customerId, now);
        r.describe(kind, orgName, String.join(",", needs), origin, destination, req.startDate(), req.endDate(), flex, adults,
                ages.isEmpty() ? null : ages.stream().map(String::valueOf).collect(Collectors.joining(",")), wheelchair, special,
                rooms, budget, note, contactName, phone, email);
        r.setExtra(extra);
        requests.save(r);
        emit(r, GroupRequestUpdatedEvent.Kind.RECEIVED);
        return view(r, false);
    }

    @Transactional(readOnly = true)
    public List<RequestResponse> listMine(UUID customerId) {
        return requests.findTop200ByCustomerIdOrderByCreatedAtDesc(customerId).stream().map(r -> view(r, false)).toList();
    }

    @Transactional(readOnly = true)
    public RequestResponse getMine(UUID customerId, UUID id) {
        return view(own(customerId, id), false);
    }

    /** Idempotent: accepting the accepted offer again returns it unchanged. No money moves. */
    @Transactional
    public RequestResponse accept(UUID customerId, UUID id, UUID offerId) {
        if (offerId == null) throw GroupRequestException.invalid("offerId", "Kabul ettiğiniz teklif sürümü belirtilmedi. Sayfayı yenileyin.");
        return decide(own(customerId, id), offerId, true);
    }

    @Transactional
    public RequestResponse decline(UUID customerId, UUID id, UUID offerId) {
        return decide(own(customerId, id), offerId, false);
    }

    // ---- operations ----

    /** One page, newest first with a stable tie break; open = NEW, IN_REVIEW and OFFERED. */
    public record RequestPage(List<RequestResponse> items, long total) { }

    @Transactional(readOnly = true)
    public RequestPage page(GroupRequest.Status status, boolean open, int page, int size) {
        java.util.Collection<GroupRequest.Status> statuses = status != null ? List.of(status)
                : open ? List.of(GroupRequest.Status.NEW, GroupRequest.Status.IN_REVIEW, GroupRequest.Status.OFFERED) : List.of(GroupRequest.Status.values());
        var p = requests.findByStatusIn(statuses, org.springframework.data.domain.PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100),
                org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "createdAt", "id")));
        // the page's offers and passenger counts in one query each (view() asks two queries per request)
        List<UUID> ids = p.getContent().stream().map(GroupRequest::getId).toList();
        java.util.Map<UUID, com.waylo.crmservice.domain.GroupOffer> newest = new java.util.HashMap<>();
        java.util.Map<UUID, Long> counts = new java.util.HashMap<>();
        if (!ids.isEmpty()) {
            for (var of : offers.findByRequestIdInOrderByCreatedAtDesc(ids)) newest.putIfAbsent(of.getRequestId(), of);
            for (Object[] row : passengers.countByRequestIds(ids)) counts.put((UUID) row[0], ((Number) row[1]).longValue());
        }
        LocalDate today = clock.today();
        return new RequestPage(p.getContent().stream().map(r -> RequestResponse.of(r,
                newest.containsKey(r.getId()) ? OfferResponse.of(newest.get(r.getId()), today) : null, true,
                counts.getOrDefault(r.getId(), 0L))).toList(), p.getTotalElements());
    }

    @Transactional(readOnly = true)
    public List<RequestResponse> listAll(GroupRequest.Status status) {
        List<GroupRequest> list = status == null ? requests.findTop200ByOrderByCreatedAtDesc() : requests.findTop200ByStatusOrderByCreatedAtDesc(status);
        return list.stream().map(r -> view(r, true)).toList();
    }

    @Transactional(readOnly = true)
    public RequestResponse getAny(UUID id) {
        return view(any(id), true);
    }

    /** "Bekleyen işler": NEW and IN_REVIEW, the oldest first. */
    @Transactional(readOnly = true)
    public WaitingResponse waiting() {
        List<GroupRequest> w = requests.findByStatusInOrderByCreatedAtAsc(WAITING);
        Set<UUID> ids = w.stream().map(GroupRequest::getId).collect(Collectors.toCollection(java.util.HashSet::new));
        Instant oldest = w.isEmpty() ? null : w.get(0).getCreatedAt();
        long count = w.size();
        for (GroupRequestMessage m : messages.findCustomerLast()) {
            if (ids.contains(m.getRequestId())) continue;
            GroupRequest r = requests.findById(m.getRequestId()).orElse(null);
            if (r == null || r.getStatus() == GroupRequest.Status.CLOSED) continue;
            boolean answeredByOffer = offers.findFirstByRequestIdOrderByCreatedAtDesc(r.getId())
                    .map(o -> o.getCreatedAt().isAfter(m.getCreatedAt())).orElse(false);
            if (answeredByOffer) continue;
            ids.add(r.getId());
            count++;
            if (oldest == null || m.getCreatedAt().isBefore(oldest)) oldest = m.getCreatedAt();
        }
        return new WaitingResponse(count, oldest);
    }

    @Transactional
    public RequestResponse startReview(UUID id) {
        GroupRequest r = any(id);
        r.startReview(clock.now());
        requests.save(r);
        return view(r, true);
    }

    @Transactional
    public RequestResponse setNote(UUID id, String note) {
        GroupRequest r = any(id);
        r.setInternalNote(text(note, 0, 4000, false, "internalNote", "İç not en fazla 4000 karakter olabilir."), clock.now());
        requests.save(r);
        return view(r, true);
    }

    /** D152 (3): operations tick or untick a step after acceptance; a tick mails the customer. Moves no money. */
    @Transactional
    public RequestResponse tickStep(UUID id, String rawStep, Boolean done) {
        GroupRequest.Step step;
        try {
            step = GroupRequest.Step.valueOf(rawStep == null ? "" : rawStep.trim().toUpperCase(java.util.Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw GroupRequestException.invalid("step", "Adım geçersiz.");
        }
        if (done == null) throw GroupRequestException.invalid("done", "Adımın yapıldı ya da geri alındı bilgisi eksik.");
        GroupRequest r = any(id);
        boolean was = switch (step) {
            case CONTRACT_SENT -> r.getContractSentAt() != null;
            case DEPOSIT_RECEIVED -> r.getDepositReceivedAt() != null;
            case CONFIRMED -> r.getConfirmedAt() != null;
        };
        r.tick(step, done, clock.now());
        requests.save(r);
        if (done && !was) {
            GroupRequestUpdatedEvent e = event(r, GroupRequestUpdatedEvent.Kind.STEP);
            e.setStep(step.name());
            outbox.write("GROUP_REQUEST", r.getId().toString(), TOPIC, r.getId().toString(), e);
        }
        return view(r, true);
    }

    @Transactional
    public RequestResponse sendOffer(UUID adminId, UUID id, OfferRequest req) {
        GroupRequest r = any(id);
        if (r.getStatus() == GroupRequest.Status.ACCEPTED || r.getStatus() == GroupRequest.Status.CLOSED) {
            throw GroupRequestException.conflict("GROUP_REQUEST_STATE", "Kabul edilmiş ya da kapatılmış talebe yeni teklif gönderilemez.");
        }
        LocalDate today = clock.today();
        if (req == null || req.lines() == null || req.lines().isEmpty()) throw GroupRequestException.invalid("lines", "Teklife en az bir satır ekleyin.");
        GroupOfferDetails details = GroupOfferRules.details(req.details());
        if (req.lines().size() > 50) throw GroupRequestException.invalid("lines", "Bir teklifte en fazla 50 satır olabilir.");
        if (req.validUntil() == null || req.validUntil().isBefore(today)) {
            throw GroupRequestException.invalid("validUntil", "Geçerlilik tarihi bugün ya da sonrası olmalı.");
        }
        String conditions = text(req.conditions(), 0, 4000, false, "conditions", "Koşullar en fazla 4000 karakter olabilir.");
        List<GroupOfferLine> lines = new ArrayList<>();
        BigDecimal total = BigDecimal.ZERO;
        int pos = 0;
        for (OfferLineRequest l : req.lines()) {
            pos++;
            String d = text(l == null ? null : l.description(), 2, 300, true, "lines", pos + ". satırın açıklamasını yazın.");
            int q = l.quantity() == null ? 0 : l.quantity();
            if (q < 1 || q > 100000) throw GroupRequestException.invalid("lines", pos + ". satırın adedi 1 ya da daha fazla olmalı.");
            BigDecimal unit = l.unitPrice();
            if (unit == null || unit.signum() < 0 || unit.scale() > 2) {
                throw GroupRequestException.invalid("lines", pos + ". satırın birim fiyatı geçerli değil (KDV dahil, en fazla iki kuruş hanesi).");
            }
            BigDecimal vat = l.vatRate();
            if (vat == null || vat.signum() < 0 || vat.compareTo(BigDecimal.valueOf(100)) > 0) {
                throw GroupRequestException.invalid("lines", pos + ". satırın KDV oranı 0 ile 100 arasında olmalı.");
            }
            BigDecimal acc = l.accommodationTaxRate() == null ? BigDecimal.ZERO : l.accommodationTaxRate();
            if (acc.signum() < 0 || acc.compareTo(BigDecimal.TEN) > 0) {
                throw GroupRequestException.invalid("lines", pos + ". satırın konaklama vergisi oranı 0 ile 10 arasında olmalı.");
            }
            GroupOfferLine line = new GroupOfferLine(pos, d, q, unit.setScale(2, RoundingMode.UNNECESSARY), vat.setScale(2, RoundingMode.HALF_UP))
                    .withAccommodationTax(acc.setScale(2, RoundingMode.HALF_UP));
            lines.add(line);
            total = total.add(line.amount());
        }
        Instant now = clock.now();
        offers.findFirstByRequestIdOrderByCreatedAtDesc(id).filter(o -> o.getStatus() == GroupOffer.Status.SENT).ifPresent(o -> {
            o.decide(GroupOffer.Status.SUPERSEDED, now);
            offers.save(o);
        });
        GroupOffer saved = offers.save(new GroupOffer(id, lines, total.setScale(2, RoundingMode.HALF_UP), req.validUntil(), conditions, adminId, now)
                .withDetails((int) offers.countByRequestId(id) + 1, details));
        r.offered(now);
        requests.save(r);
        GroupRequestUpdatedEvent e = event(r, GroupRequestUpdatedEvent.Kind.OFFERED);
        e.setOffer(GroupOfferRules.summary(OfferResponse.of(saved, today, GroupDtos.people(r))));
        outbox.write("GROUP_REQUEST", r.getId().toString(), TOPIC, r.getId().toString(), e);
        return view(r, true);
    }

    /**
     * COMPANY-CUSTOMERS-CONTRACT 1.4 "Soru sor" / "Değişiklik iste" / answer to "Teyit istenen". Goes to operations
     * (waiting work). A change wish needs an offer that can still be answered.
     */
    @Transactional
    public RequestResponse customerMessage(UUID customerId, UUID id, MessageRequest req) {
        GroupRequest r = own(customerId, id);
        GroupRequestMessage.Kind kind = GroupOfferRules.kind(req == null ? null : req.kind(), true);
        String body = text(req == null ? null : req.body(), 2, 2000, true, "body", "Mesajınızı yazın (2 ile 2000 karakter).");
        if (r.getStatus() == GroupRequest.Status.CLOSED) throw GroupRequestException.conflict("GROUP_REQUEST_STATE", "Kapatılmış talebe mesaj yazılamaz.");
        if (messages.countByRequestIdAndAuthorRole(id, GroupRequestMessage.Role.CUSTOMER) >= 50) {
            throw GroupRequestException.conflict("GROUP_MESSAGE_LIMIT", "Bu talepte en fazla 50 mesaj yazabilirsiniz. Destek talebi açın.");
        }
        GroupOffer latest = offers.findFirstByRequestIdOrderByCreatedAtDesc(id).orElse(null);
        if (kind == GroupRequestMessage.Kind.CHANGE && (latest == null || latest.getStatus() != GroupOffer.Status.SENT)) {
            throw GroupRequestException.conflict("GROUP_OFFER_CLOSED", "Değişiklik istemek için yanıt bekleyen bir teklif olmalı.");
        }
        UUID offerId = req.offerId() != null ? req.offerId() : latest == null ? null : latest.getId();
        if (offerId != null && offers.findById(offerId).filter(o -> o.getRequestId().equals(id)).isEmpty()) offerId = null;
        messages.save(new GroupRequestMessage(id, offerId, GroupRequestMessage.Role.CUSTOMER, customerId, kind, body, clock.now()));
        return view(r, false);
    }

    /** Operations answer or ask ("Teyit istenen"); the customer gets a mail. */
    @Transactional
    public RequestResponse operationsMessage(UUID adminId, UUID id, MessageRequest req) {
        GroupRequest r = any(id);
        GroupRequestMessage.Kind kind = GroupOfferRules.kind(req == null ? null : req.kind(), false);
        String body = text(req == null ? null : req.body(), 2, 2000, true, "body", "Mesajı yazın (2 ile 2000 karakter).");
        if (r.getStatus() == GroupRequest.Status.CLOSED) throw GroupRequestException.conflict("GROUP_REQUEST_STATE", "Kapatılmış talebe mesaj yazılamaz.");
        UUID offerId = offers.findFirstByRequestIdOrderByCreatedAtDesc(id).map(GroupOffer::getId).orElse(null);
        messages.save(new GroupRequestMessage(id, offerId, GroupRequestMessage.Role.OPERATIONS, adminId, kind, body, clock.now()));
        emit(r, GroupRequestUpdatedEvent.Kind.MESSAGE);
        return view(r, true);
    }

    @Transactional
    public RequestResponse close(UUID id) {
        GroupRequest r = any(id);
        boolean was = r.getStatus() != GroupRequest.Status.CLOSED;
        Instant now = clock.now();
        offers.findFirstByRequestIdOrderByCreatedAtDesc(id).filter(o -> o.getStatus() == GroupOffer.Status.SENT).ifPresent(o -> {
            o.decide(GroupOffer.Status.SUPERSEDED, now);
            offers.save(o);
        });
        r.close(now);
        requests.save(r);
        if (was) emit(r, GroupRequestUpdatedEvent.Kind.CLOSED);
        return view(r, true);
    }

    /** Daily: a sent offer past its last valid day expires and so does its request. */
    @Scheduled(cron = "${waylo.crm.group.expire-cron:0 5 0 * * *}", zone = "Europe/Istanbul")
    @Transactional
    public int expireOffers() {
        LocalDate today = clock.today();
        Instant now = clock.now();
        int n = 0;
        for (GroupOffer o : offers.findByStatusAndValidUntilBefore(GroupOffer.Status.SENT, today)) {
            o.decide(GroupOffer.Status.EXPIRED, now);
            offers.save(o);
            GroupRequest r = requests.findById(o.getRequestId()).orElse(null);
            if (r != null && r.getStatus() == GroupRequest.Status.OFFERED) {
                r.decided(GroupRequest.Status.EXPIRED, now);
                requests.save(r);
                emit(r, GroupRequestUpdatedEvent.Kind.EXPIRED);
            }
            n++;
        }
        return n;
    }

    // ---- internals ----

    private RequestResponse decide(GroupRequest r, UUID offerId, boolean accept) {
        GroupOffer o = offers.findFirstByRequestIdOrderByCreatedAtDesc(r.getId())
                .orElseThrow(() -> new ResourceNotFoundException("GroupOffer", "requestId", r.getId()));
        if (offerId != null && !offerId.equals(o.getId())) {
            throw GroupRequestException.conflict("GROUP_OFFER_REPLACED", "Bu teklifin yerine yeni bir teklif gönderildi. Sayfayı yenileyin.");
        }
        GroupOffer.Status wanted = accept ? GroupOffer.Status.ACCEPTED : GroupOffer.Status.DECLINED;
        if (o.getStatus() == wanted) return view(r, false); // a second click changes nothing
        if (o.getStatus() != GroupOffer.Status.SENT || r.getStatus() != GroupRequest.Status.OFFERED) {
            throw GroupRequestException.conflict("GROUP_OFFER_CLOSED", "Bu teklif artık yanıtlanamaz.");
        }
        LocalDate today = clock.today();
        if (o.expiredOn(today)) {
            throw GroupRequestException.conflict("GROUP_OFFER_EXPIRED", "Teklifin geçerlilik süresi doldu. Yeni teklif için bizimle iletişime geçin.");
        }
        Instant now = clock.now();
        o.decide(wanted, now);
        offers.save(o);
        r.decided(accept ? GroupRequest.Status.ACCEPTED : GroupRequest.Status.DECLINED, now);
        requests.save(r);
        emit(r, accept ? GroupRequestUpdatedEvent.Kind.ACCEPTED : GroupRequestUpdatedEvent.Kind.DECLINED);
        return view(r, false);
    }

    private RequestResponse view(GroupRequest r, boolean admin) {
        LocalDate today = clock.today();
        int people = GroupDtos.people(r);
        OfferResponse offer = offers.findFirstByRequestIdOrderByCreatedAtDesc(r.getId()).map(o -> OfferResponse.of(o, today, people)).orElse(null);
        List<GroupOffer> all = offers.findByRequestIdOrderByCreatedAtDesc(r.getId());
        List<OfferResponse> previous = all == null ? List.of() : all.stream()
                .filter(o -> offer == null || !o.getId().equals(offer.id())).map(o -> OfferResponse.of(o, today, people)).toList();
        java.util.Map<UUID, Integer> versions = new java.util.HashMap<>();
        if (all != null) all.forEach(o -> versions.put(o.getId(), o.getVersionNo()));
        List<GroupRequestMessage> list = messages.findByRequestIdOrderByCreatedAtAsc(r.getId());
        List<MessageResponse> msgs = list == null ? List.of() : list.stream().map(m -> new MessageResponse(m.getId(), m.getAuthorRole().name(),
                m.getKind().name(), m.getBody(), m.getOfferId(), m.getOfferId() == null ? null : versions.get(m.getOfferId()), m.getCreatedAt())).toList();
        boolean waitingForUs = !msgs.isEmpty() && "CUSTOMER".equals(msgs.get(msgs.size() - 1).authorRole())
                && (offer == null || offer.createdAt().isBefore(msgs.get(msgs.size() - 1).createdAt()));
        return RequestResponse.of(r, offer, admin, passengers.countByRequestId(r.getId()), previous, msgs, waitingForUs);
    }

    GroupRequest own(UUID customerId, UUID id) {
        return requests.findById(id).filter(r -> r.getCustomerId().equals(customerId))
                .orElseThrow(() -> new ResourceNotFoundException("GroupRequest", "id", id));
    }

    GroupRequest any(UUID id) {
        return requests.findById(id).orElseThrow(() -> new ResourceNotFoundException("GroupRequest", "id", id));
    }

    private void emit(GroupRequest r, GroupRequestUpdatedEvent.Kind kind) {
        outbox.write("GROUP_REQUEST", r.getId().toString(), TOPIC, r.getId().toString(), event(r, kind));
    }

    private static GroupRequestUpdatedEvent event(GroupRequest r, GroupRequestUpdatedEvent.Kind kind) {
        return new GroupRequestUpdatedEvent(r.getId(), r.getCustomerId(), r.getOrganizationName(), kind);
    }

    private static String text(String raw, int min, int max, boolean required, String field, String message) {
        String v = raw == null ? "" : raw.trim().replaceAll("[ \\t]+", " ");
        if (v.isEmpty()) {
            if (required) throw GroupRequestException.invalid(field, message);
            return null;
        }
        if (v.length() < min || v.length() > max) throw GroupRequestException.invalid(field, message);
        return v;
    }

    private static <E extends Enum<E>> E parse(Class<E> type, String raw, String field, String message) {
        try {
            return Enum.valueOf(type, raw == null ? "" : raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw GroupRequestException.invalid(field, message);
        }
    }
}
