package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.GroupOffer;
import com.waylo.crmservice.domain.GroupRequest;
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
    }

    private void rebuild() {
        service = new GroupRequestService(requests, offers, passengers, outbox, GroupClock.fixed(Clock.fixed(now, ZoneOffset.UTC)));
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
}
