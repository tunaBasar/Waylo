package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.GroupOffer;
import com.waylo.crmservice.domain.GroupRequest;
import com.waylo.crmservice.domain.GroupRequestMessage;
import com.waylo.crmservice.dto.GroupDtos;
import com.waylo.crmservice.repository.GroupRequestMessageRepository;
import com.waylo.crmservice.dto.GroupDtos.CreateRequest;
import com.waylo.crmservice.dto.GroupDtos.OfferLineRequest;
import com.waylo.crmservice.dto.GroupDtos.OfferRequest;
import com.waylo.crmservice.dto.GroupDtos.RequestResponse;
import com.waylo.crmservice.event.GroupRequestUpdatedEvent;
import com.waylo.crmservice.event.OutboxWriter;
import com.waylo.crmservice.exception.GroupRequestException;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.repository.GroupOfferRepository;
import com.waylo.crmservice.repository.GroupPassengerRepository;
import com.waylo.crmservice.repository.GroupRequestRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class GroupRequestServiceTest {

    // 10:00 Istanbul on 31.12.2026
    private Instant now = Instant.parse("2026-12-31T07:00:00Z");
    private final GroupRequestRepository requests = mock(GroupRequestRepository.class);
    private final GroupOfferRepository offers = mock(GroupOfferRepository.class);
    private final GroupPassengerRepository passengers = mock(GroupPassengerRepository.class);
    private final OutboxWriter outbox = mock(OutboxWriter.class);
    private final Map<UUID, GroupRequest> reqStore = new HashMap<>();
    private final List<GroupOffer> offerStore = new ArrayList<>();
    private GroupRequestService service;
    private final UUID customer = UUID.randomUUID();
    private final UUID admin = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        rebuild();
        when(requests.save(any())).thenAnswer(a -> { GroupRequest r = a.getArgument(0); reqStore.put(r.getId(), r); return r; });
        when(requests.findById(any())).thenAnswer(a -> Optional.ofNullable(reqStore.get(a.<UUID>getArgument(0))));
        when(offers.save(any())).thenAnswer(a -> { GroupOffer o = a.getArgument(0); if (!offerStore.contains(o)) offerStore.add(o); return o; });
        when(offers.findFirstByRequestIdOrderByCreatedAtDesc(any())).thenAnswer(a -> offerStore.stream()
                .filter(o -> o.getRequestId().equals(a.getArgument(0))).max(Comparator.comparing(GroupOffer::getCreatedAt)));
        when(offers.findByStatusAndValidUntilBefore(any(), any())).thenAnswer(a -> offerStore.stream()
                .filter(o -> o.getStatus() == a.getArgument(0) && o.getValidUntil().isBefore(a.getArgument(1))).toList());
        when(offers.findByRequestIdOrderByCreatedAtDesc(any())).thenAnswer(a -> offerStore.stream()
                .filter(o -> o.getRequestId().equals(a.getArgument(0))).sorted(Comparator.comparing(GroupOffer::getCreatedAt).reversed()).toList());
        when(offers.countByRequestId(any())).thenAnswer(a -> offerStore.stream().filter(o -> o.getRequestId().equals(a.getArgument(0))).count());
        when(offers.findById(any())).thenAnswer(a -> offerStore.stream().filter(o -> o.getId().equals(a.getArgument(0))).findFirst());
        when(messages.save(any())).thenAnswer(a -> { GroupRequestMessage m = a.getArgument(0); messageStore.add(m); return m; });
        when(messages.findByRequestIdOrderByCreatedAtAsc(any())).thenAnswer(a -> messageStore.stream()
                .filter(m -> m.getRequestId().equals(a.getArgument(0))).toList());
        when(messages.countByRequestIdAndAuthorRole(any(), any())).thenAnswer(a -> messageStore.stream()
                .filter(m -> m.getRequestId().equals(a.getArgument(0)) && m.getAuthorRole() == a.getArgument(1)).count());
        when(messages.findCustomerLast()).thenAnswer(a -> messageStore.stream().filter(m -> messageStore.stream()
                .filter(x -> x.getRequestId().equals(m.getRequestId())).reduce((x, y) -> y).orElseThrow() == m
                && m.getAuthorRole() == GroupRequestMessage.Role.CUSTOMER).toList());
        when(requests.findByStatusInOrderByCreatedAtAsc(any())).thenAnswer(a -> reqStore.values().stream()
                .filter(r -> a.<java.util.Collection<?>>getArgument(0).contains(r.getStatus())).toList());
    }

    private final GroupRequestMessageRepository messages = mock(GroupRequestMessageRepository.class);
    private final List<GroupRequestMessage> messageStore = new ArrayList<>();

    private void rebuild() {
        service = new GroupRequestService(requests, offers, passengers, outbox, GroupClock.fixed(Clock.fixed(now, ZoneOffset.UTC)), messages);
    }

    private CreateRequest valid() {
        return new CreateRequest("SCHOOL", "Atatürk Lisesi", List.of("bus", "HOTEL", "TOUR"), "Ankara", "İzmir",
                LocalDate.parse("2027-04-10"), LocalDate.parse("2027-04-14"), "FEW_DAYS", 40, List.of(8, 12), 1,
                "Bir öğrenci rampa gerektiriyor", 20, "150.000 TL", "Öğretmenler ayrı odada", "Ayşe Yılmaz",
                "0532 111 22 33", "Ayse@Okul.k12.tr");
    }

    private OfferRequest offer(LocalDate validUntil) {
        return new OfferRequest(List.of(new OfferLineRequest("Otobüs İzmir gidiş dönüş", 42, new BigDecimal("1250.00"), new BigDecimal("20")),
                new OfferLineRequest("Otel, 4 gece yarım pansiyon", 20, new BigDecimal("9800.50"), new BigDecimal("10"))),
                validUntil, "Ödeme operasyon ekibiyle havale ile yapılır.");
    }

    private RequestResponse offered() {
        RequestResponse r = service.create(customer, valid());
        service.startReview(r.id());
        return service.sendOffer(admin, r.id(), offer(LocalDate.parse("2027-01-10")));
    }

    @Test
    void create_normalizes_and_mails_received() {
        RequestResponse r = service.create(customer, valid());
        assertThat(r.status()).isEqualTo("NEW");
        assertThat(r.needs()).containsExactly("BUS", "HOTEL", "TOUR");
        assertThat(r.childrenAges()).containsExactly(8, 12);
        assertThat(r.contactPhone()).isEqualTo("05321112233");
        assertThat(r.contactEmail()).isEqualTo("ayse@okul.k12.tr");
        assertThat(r.internalNote()).isNull();
        ArgumentCaptor<Object> ev = ArgumentCaptor.forClass(Object.class);
        verify(outbox).write(eq("GROUP_REQUEST"), anyString(), eq("group-request-events"), anyString(), ev.capture());
        assertThat(((GroupRequestUpdatedEvent) ev.getValue()).getKind()).isEqualTo(GroupRequestUpdatedEvent.Kind.RECEIVED);
    }

    @Test
    void create_rejects_bad_fields_with_their_name() {
        CreateRequest v = valid();
        assertThatThrownBy(() -> service.create(customer, new CreateRequest(v.organizationKind(), v.organizationName(), List.of("SHIP"),
                v.origin(), v.destination(), v.startDate(), v.endDate(), v.flexibility(), v.adults(), v.childrenAges(), v.wheelchairUsers(),
                v.specialNeeds(), v.rooms(), v.budget(), v.note(), v.contactName(), v.contactPhone(), v.contactEmail())))
                .isInstanceOf(GroupRequestException.class).hasFieldOrPropertyWithValue("field", "needs");
        assertThatThrownBy(() -> service.create(customer, new CreateRequest(v.organizationKind(), v.organizationName(), v.needs(),
                v.origin(), v.destination(), LocalDate.parse("2026-12-30"), v.endDate(), v.flexibility(), v.adults(), v.childrenAges(),
                v.wheelchairUsers(), v.specialNeeds(), v.rooms(), v.budget(), v.note(), v.contactName(), v.contactPhone(), v.contactEmail())))
                .hasFieldOrPropertyWithValue("field", "startDate");
        assertThatThrownBy(() -> service.create(customer, new CreateRequest(v.organizationKind(), v.organizationName(), v.needs(),
                v.origin(), v.destination(), v.startDate(), v.endDate(), v.flexibility(), v.adults(), List.of(18), v.wheelchairUsers(),
                v.specialNeeds(), v.rooms(), v.budget(), v.note(), v.contactName(), v.contactPhone(), v.contactEmail())))
                .hasFieldOrPropertyWithValue("field", "childrenAges");
    }

    @Test
    void offer_total_is_the_sum_of_vat_included_lines() {
        RequestResponse r = offered();
        assertThat(r.status()).isEqualTo("OFFERED");
        assertThat(r.offer().total()).isEqualByComparingTo("248510.00"); // 42*1250 + 20*9800.50
        assertThat(r.offer().lines()).hasSize(2);
    }

    @Test
    void accept_is_idempotent_and_moves_no_money() {
        RequestResponse r = offered();
        RequestResponse a1 = service.accept(customer, r.id(), r.offer().id());
        RequestResponse a2 = service.accept(customer, r.id(), r.offer().id());
        assertThat(a1.status()).isEqualTo("ACCEPTED");
        assertThat(a2.status()).isEqualTo("ACCEPTED");
        assertThat(a2.offer().decidedAt()).isEqualTo(a1.offer().decidedAt());
        // RECEIVED, OFFERED, ACCEPTED: the second accept wrote nothing
        verify(outbox, times(3)).write(anyString(), anyString(), anyString(), anyString(), any());
        assertThatThrownBy(() -> service.decline(customer, r.id(), r.offer().id())).hasFieldOrPropertyWithValue("code", "GROUP_OFFER_CLOSED");
    }

    @Test
    void expired_offer_cannot_be_accepted_and_the_job_expires_it() {
        RequestResponse r = offered();
        now = Instant.parse("2027-01-10T20:59:00Z"); // 23:59 Istanbul on the last valid day
        rebuild();
        assertThat(service.getMine(customer, r.id()).offer().expired()).isFalse();
        now = Instant.parse("2027-01-10T21:00:00Z"); // 00:00 Istanbul on 11.01
        rebuild();
        assertThatThrownBy(() -> service.accept(customer, r.id(), r.offer().id())).hasFieldOrPropertyWithValue("code", "GROUP_OFFER_EXPIRED");
        assertThat(service.expireOffers()).isEqualTo(1);
        assertThat(service.getMine(customer, r.id()).status()).isEqualTo("EXPIRED");
        assertThat(service.expireOffers()).isZero();
    }

    @Test
    void new_offer_replaces_the_open_one_and_old_id_is_refused() {
        RequestResponse r = offered();
        UUID first = r.offer().id();
        now = now.plusSeconds(60);
        rebuild();
        RequestResponse r2 = service.sendOffer(admin, r.id(), offer(LocalDate.parse("2027-01-20")));
        assertThat(offerStore.stream().filter(o -> o.getId().equals(first)).findFirst().orElseThrow().getStatus())
                .isEqualTo(GroupOffer.Status.SUPERSEDED);
        assertThatThrownBy(() -> service.accept(customer, r.id(), first)).hasFieldOrPropertyWithValue("code", "GROUP_OFFER_REPLACED");
        assertThat(service.accept(customer, r.id(), r2.offer().id()).status()).isEqualTo("ACCEPTED");
        assertThatThrownBy(() -> service.sendOffer(admin, r.id(), offer(LocalDate.parse("2027-01-20"))))
                .hasFieldOrPropertyWithValue("code", "GROUP_REQUEST_STATE");
    }

    @Test
    void foreign_request_is_not_found_and_internal_note_is_admin_only() {
        RequestResponse r = service.create(customer, valid());
        service.setNote(r.id(), "Okul müdürü ile görüşüldü");
        assertThat(service.getAny(r.id()).internalNote()).isEqualTo("Okul müdürü ile görüşüldü");
        assertThat(service.getMine(customer, r.id()).internalNote()).isNull();
        assertThatThrownBy(() -> service.getMine(UUID.randomUUID(), r.id())).isInstanceOf(ResourceNotFoundException.class);
    }

    // ---- COMPANY-CUSTOMERS-CONTRACT 1 ----

    private CreateRequest school(GroupDtos.Institution inst) {
        CreateRequest v = valid();
        return new CreateRequest(v.organizationKind(), v.organizationName(), v.needs(), v.origin(), v.destination(), v.startDate(),
                v.endDate(), v.flexibility(), 4, List.of(), 1, null, 22, null, "Fatura okul adına", v.contactName(), v.contactPhone(),
                v.contactEmail(), inst, new GroupDtos.AgeGroups(null, null, null, 40, null, 22, 22, 4));
    }

    @Test
    void sums_follow_the_order_rule_and_add_up_to_the_kurus() {
        RequestResponse r = service.create(customer, school(null));
        assertThat(r.people()).isEqualTo(44);
        OfferRequest o = new OfferRequest(List.of(
                new OfferLineRequest("Otel 3 oda 3 gece", 1, new BigDecimal("12240.00"), new BigDecimal("10"), new BigDecimal("1")),
                new OfferLineRequest("Otobüs", 2, new BigDecimal("42000.00"), new BigDecimal("20"))),
                LocalDate.parse("2027-01-10"), null,
                new GroupDtos.OfferDetails(null, null, "  ", "1. gün: Ankara\n2. gün: Troya", null, null, null, null,
                        List.of("havale", "VADE"), "30 gün", null, null));
        RequestResponse s = service.sendOffer(admin, r.id(), o);
        var sums = s.offer().sums();
        assertThat(sums.vat()).hasSize(2);
        assertThat(sums.vat().get(0).amount()).isEqualByComparingTo("1102.70");
        assertThat(sums.accommodationTax()).isEqualByComparingTo("110.27");
        assertThat(sums.vat().get(1).amount()).isEqualByComparingTo("14000.00");
        assertThat(sums.base().add(sums.vatTotal()).add(sums.accommodationTax())).isEqualByComparingTo(sums.total());
        assertThat(sums.total()).isEqualByComparingTo("96240.00");
        assertThat(sums.perPerson()).isEqualByComparingTo("2187.27");
        assertThat(s.offer().details().transportCompany()).isNull();
        assertThat(s.offer().details().paymentMethods()).containsExactly("HAVALE", "VADE");
        assertThat(s.offer().versionNo()).isEqualTo(1);
    }

    @Test
    void institution_and_age_groups_are_checked_and_shown() {
        assertThatThrownBy(() -> service.create(customer, school(new GroupDtos.Institution("Okul", "Çankaya", "1234567891", null))))
                .hasFieldOrPropertyWithValue("field", "institution.taxNumber");
        RequestResponse r = service.create(customer, school(new GroupDtos.Institution("Atatürk Lisesi Müdürlüğü", "Çankaya", "1111111114", "0312 111 22 33")));
        assertThat(r.institution().taxNumber()).isEqualTo("1111111114");
        assertThat(r.institution().phone()).isEqualTo("03121112233");
        assertThat(r.ageGroups().kids13to17()).isEqualTo(40);
        CreateRequest v = valid();
        assertThatThrownBy(() -> service.create(customer, new CreateRequest(v.organizationKind(), v.organizationName(), v.needs(), v.origin(),
                v.destination(), v.startDate(), v.endDate(), v.flexibility(), 4, List.of(), 0, null, null, null, null, v.contactName(),
                v.contactPhone(), v.contactEmail(), null, new GroupDtos.AgeGroups(null, null, null, 40, null, null, null, 5))))
                .hasFieldOrPropertyWithValue("field", "ageGroups.leaders");
    }

    @Test
    void versions_stay_readable_and_accept_needs_the_exact_version() {
        RequestResponse r = offered();
        now = now.plusSeconds(60);
        rebuild();
        RequestResponse r2 = service.sendOffer(admin, r.id(), offer(LocalDate.parse("2027-01-20")));
        assertThat(r2.offer().versionNo()).isEqualTo(2);
        assertThat(r2.previousOffers()).extracting(GroupDtos.OfferResponse::versionNo).containsExactly(1);
        assertThat(r2.previousOffers().get(0).status()).isEqualTo("SUPERSEDED");
        assertThatThrownBy(() -> service.accept(customer, r.id(), null)).hasFieldOrPropertyWithValue("field", "offerId");
    }

    @Test
    void questions_go_to_operations_and_answers_come_back_by_mail() {
        RequestResponse r = offered();
        assertThat(service.waiting().count()).isZero();
        now = now.plusSeconds(60);
        rebuild();
        RequestResponse q = service.customerMessage(customer, r.id(), new GroupDtos.MessageRequest("CHANGE", "Otel merkeze yakın olsun", null));
        assertThat(q.messages()).hasSize(1);
        assertThat(q.messages().get(0).offerVersion()).isEqualTo(1);
        assertThat(q.waitingForUs()).isTrue();
        assertThat(service.waiting().count()).isEqualTo(1);
        now = now.plusSeconds(60);
        rebuild();
        RequestResponse a = service.operationsMessage(admin, r.id(), new GroupDtos.MessageRequest("ANSWER", "Yeni sürümü gönderiyoruz", null));
        assertThat(a.waitingForUs()).isFalse();
        assertThat(service.waiting().count()).isZero();
        ArgumentCaptor<Object> ev = ArgumentCaptor.forClass(Object.class);
        verify(outbox, atLeastOnce()).write(anyString(), anyString(), anyString(), anyString(), ev.capture());
        assertThat(ev.getAllValues()).map(e -> ((GroupRequestUpdatedEvent) e).getKind()).contains(GroupRequestUpdatedEvent.Kind.MESSAGE);
        GroupRequestUpdatedEvent offeredEvent = ev.getAllValues().stream().map(e -> (GroupRequestUpdatedEvent) e)
                .filter(e -> e.getKind() == GroupRequestUpdatedEvent.Kind.OFFERED).findFirst().orElseThrow();
        assertThat(offeredEvent.getOffer().total()).isEqualByComparingTo("248510.00");
        assertThat(offeredEvent.getOffer().lines()).hasSize(2);
        assertThatThrownBy(() -> service.customerMessage(customer, r.id(), new GroupDtos.MessageRequest("OPS_QUESTION", "olmaz", null)))
                .hasFieldOrPropertyWithValue("field", "kind");
        assertThatThrownBy(() -> service.customerMessage(UUID.randomUUID(), r.id(), new GroupDtos.MessageRequest("QUESTION", "Merhaba", null)))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void adminPage_readsOffersAndPassengerCountsOnceForThePage_andStableOrder() {
        List<GroupRequest> created = new ArrayList<>();
        for (int i = 0; i < 30; i++) {
            RequestResponse r = service.create(customer, valid());
            created.add(reqStore.get(r.id()));
        }
        when(requests.findByStatusIn(any(), any())).thenAnswer(a -> new org.springframework.data.domain.PageImpl<>(created.subList(0, 25),
                a.getArgument(1), 30));
        when(offers.findByRequestIdInOrderByCreatedAtDesc(any())).thenReturn(List.of());
        when(passengers.countByRequestIds(any())).thenReturn(List.of());
        clearInvocations(offers, passengers);

        var page = service.page(null, true, 0, 25);

        assertThat(page.items()).hasSize(25);
        assertThat(page.total()).isEqualTo(30);
        // hog 01.01.2027: one query each for the page, never two per request
        verify(offers, times(1)).findByRequestIdInOrderByCreatedAtDesc(any());
        verify(passengers, times(1)).countByRequestIds(any());
        verify(offers, never()).findFirstByRequestIdOrderByCreatedAtDesc(any());
        verify(passengers, never()).countByRequestId(any());
        var pageable = org.mockito.ArgumentCaptor.forClass(org.springframework.data.domain.Pageable.class);
        verify(requests).findByStatusIn(eq(List.of(GroupRequest.Status.NEW, GroupRequest.Status.IN_REVIEW, GroupRequest.Status.OFFERED)), pageable.capture());
        assertThat(pageable.getValue().getSort().toString()).isEqualTo("createdAt: DESC,id: DESC");
    }

    @Test
    void d152StepsAfterAcceptanceAreTickedByHandAndMailOnce() {
        RequestResponse r = offered();
        assertThat(r.steps()).isEmpty();
        assertThatThrownBy(() -> service.tickStep(r.id(), "CONTRACT_SENT", true)).hasMessageContaining("bu işlem yapılamaz");
        service.accept(customer, r.id(), r.offer().id());
        RequestResponse x = service.tickStep(r.id(), "contract_sent", true);
        assertThat(x.steps()).extracting(GroupDtos.Step::key)
                .containsExactly("ACCEPTED", "CONTRACT_SENT", "DEPOSIT_RECEIVED", "PASSENGERS_COMPLETE", "CONFIRMED");
        assertThat(x.steps().get(1).done()).isTrue();
        assertThat(x.steps().get(1).at()).isNotNull();
        assertThat(x.steps().get(3).done()).isFalse();
        service.tickStep(r.id(), "CONTRACT_SENT", true);   // again: no second mail
        assertThat(service.tickStep(r.id(), "CONTRACT_SENT", false).steps().get(1).done()).isFalse();
        assertThatThrownBy(() -> service.tickStep(r.id(), "PAID", true)).isInstanceOf(GroupRequestException.class);
        org.mockito.ArgumentCaptor<Object> ev = org.mockito.ArgumentCaptor.forClass(Object.class);
        org.mockito.Mockito.verify(outbox, org.mockito.Mockito.atLeastOnce()).write(any(), any(), any(), any(), ev.capture());
        assertThat(ev.getAllValues().stream().filter(o -> o instanceof GroupRequestUpdatedEvent g
                && g.getKind() == GroupRequestUpdatedEvent.Kind.STEP && "CONTRACT_SENT".equals(g.getStep())).count()).isEqualTo(1);
    }
}
