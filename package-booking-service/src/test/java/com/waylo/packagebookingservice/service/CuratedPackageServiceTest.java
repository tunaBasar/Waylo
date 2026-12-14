package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.client.AuthOrganizationClient;
import com.waylo.packagebookingservice.client.CarHoldClient;
import com.waylo.packagebookingservice.client.FlightHoldClient;
import com.waylo.packagebookingservice.client.HotelHoldClient;
import com.waylo.packagebookingservice.client.HotelServiceClient;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.client.PricingClient;
import com.waylo.packagebookingservice.domain.CuratedPackage;
import com.waylo.packagebookingservice.domain.CuratedPackage.OwnerType;
import com.waylo.packagebookingservice.domain.CuratedPackage.Status;
import com.waylo.packagebookingservice.domain.CuratedPackage.TransportMode;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos.Request;
import com.waylo.packagebookingservice.dto.PackageOrderCreateRequest;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.CuratedPackageException;
import com.waylo.packagebookingservice.repository.CuratedPackageRepository;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** D118 (CURATED-PACKAGES-CONTRACT.md 2, 3, 4.4): validation, state machine and the order link. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class CuratedPackageServiceTest {

    private static final ZoneId IST = ZoneId.of("Europe/Istanbul");
    private static final Instant NOW = Instant.parse("2026-12-14T09:00:00Z");
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 14);

    @Mock CuratedPackageRepository repository;
    @Mock OrderRepository orderRepository;
    @Mock HotelServiceClient hotelClient;
    @Mock AuthOrganizationClient organizationClient;
    @Mock AuthAccessClient accessClient;

    private CuratedPackageService service;
    private final UUID user = UUID.randomUUID();
    private final UUID org = UUID.randomUUID();
    private final UUID hotelId = UUID.randomUUID();
    private final UUID coverId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        service = new CuratedPackageService(repository, orderRepository, hotelClient, organizationClient, accessClient,
                Clock.fixed(NOW, IST));
        when(accessClient.check(user, org, "PACKAGE_MANAGE")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        when(organizationClient.getOrganization(org))
                .thenReturn(new AuthOrganizationClient.OrganizationDetail(org, "Ege Turizm", "ACTIVE", "HOTEL"));
        when(hotelClient.getHotel(hotelId)).thenReturn(new HotelServiceClient.Envelope<>(
                new HotelServiceClient.HotelDto(hotelId, "Deniz Oteli", "İzmir", "TR", 4, true, coverId, "Foto: Otel")));
        when(repository.save(any(CuratedPackage.class))).thenAnswer(inv -> {
            CuratedPackage p = inv.getArgument(0);
            if (p.getId() == null) p.setId(UUID.randomUUID());
            return p;
        });
        when(orderRepository.countByCuratedPackageIds(anyCollection(), anyCollection())).thenReturn(List.of());
    }

    private Request request(String mode, String origin) {
        return new Request("Ege kaçamağı", "Üç gece denize sıfır otel ve uçak.", null, 3, null, null,
                hotelId, null, null, mode, origin, null, null, null);
    }

    private CuratedPackage stored(OwnerType owner, Status status) {
        CuratedPackage p = new CuratedPackage();
        p.setId(UUID.randomUUID());
        p.setOwnerType(owner);
        p.setOrganizationId(owner == OwnerType.PARTNER ? org : null);
        p.setCreatorName(owner == OwnerType.PARTNER ? "Ege Turizm" : "Waylo");
        p.setStatus(status);
        p.setTitle("Ege kaçamağı");
        p.setSummary("Üç gece denize sıfır otel.");
        p.setCity("İzmir");
        p.setNights((short) 3);
        p.setHotelId(hotelId);
        p.setHotelName("Deniz Oteli");
        p.setTransportMode(TransportMode.NONE);
        when(repository.findById(p.getId())).thenReturn(Optional.of(p));
        return p;
    }

    private static void assertCode(Runnable call, String code, String field) {
        assertThatThrownBy(call::run).isInstanceOfSatisfying(CuratedPackageException.class, e -> {
            assertThat(e.getCode()).isEqualTo(code);
            if (field != null) assertThat(e.getField()).isEqualTo(field);
        });
    }

    @Nested
    class Validation {

        @Test
        void partnerCreate_copiesHotelSnapshotAndOrganizationName() {
            var created = service.partnerCreate(user, org, request("FLIGHT", "İstanbul"));
            assertThat(created.status()).isEqualTo("DRAFT");
            assertThat(created.ownerType()).isEqualTo("PARTNER");
            assertThat(created.creatorName()).isEqualTo("Ege Turizm");
            assertThat(created.city()).isEqualTo("İzmir");
            assertThat(created.hotel().name()).isEqualTo("Deniz Oteli");
            assertThat(created.hotel().stars()).isEqualTo(4);
            assertThat(created.hotel().coverMediaId()).isEqualTo(coverId);
            assertThat(created.hotel().coverCredit()).isEqualTo("Foto: Otel");
            assertThat(created.transport().originCity()).isEqualTo("İstanbul");
            assertThat(created.car()).isNull();
            assertThat(created.orderCount()).isZero();
        }

        @Test
        void originCityEqualToPackageCity_isInvalidIgnoringCaseAndDiacritics() {
            assertCode(() -> service.partnerCreate(user, org, request("BUS", "izmir")), "PACKAGE_INVALID", "originCity");
        }

        @Test
        void flightWithoutOrigin_isInvalid() {
            assertCode(() -> service.partnerCreate(user, org, request("FLIGHT", null)), "PACKAGE_INVALID", "originCity");
        }

        @Test
        void noneTransport_dropsOriginCity() {
            var created = service.partnerCreate(user, org, request("NONE", "Ankara"));
            assertThat(created.transport().mode()).isEqualTo("NONE");
            assertThat(created.transport().originCity()).isNull();
        }

        @Test
        void unknownTransportMode_isInvalid() {
            assertCode(() -> service.partnerCreate(user, org, request("SHIP", "Ankara")), "PACKAGE_INVALID", "transportMode");
        }

        @Test
        void shortTitle_isInvalid() {
            var r = new Request("Ege", "Üç gece denize sıfır otel.", null, 3, null, null, hotelId, null, null, "NONE",
                    null, null, null, null);
            assertCode(() -> service.partnerCreate(user, org, r), "PACKAGE_INVALID", "title");
        }

        @Test
        void nightsOutOfRange_isInvalid() {
            var r = new Request("Ege kaçamağı", "Üç gece denize sıfır otel.", null, 22, null, null, hotelId, null, null,
                    "NONE", null, null, null, null);
            assertCode(() -> service.partnerCreate(user, org, r), "PACKAGE_INVALID", "nights");
        }

        @Test
        void windowEndBeforeStart_isInvalid() {
            var r = new Request("Ege kaçamağı", "Üç gece denize sıfır otel.", null, 3, TODAY.plusDays(10), TODAY.plusDays(5),
                    hotelId, null, null, "NONE", null, null, null, null);
            assertCode(() -> service.partnerCreate(user, org, r), "PACKAGE_INVALID", "startTo");
        }

        @Test
        void carWithoutBranchName_isInvalid() {
            var r = new Request("Ege kaçamağı", "Üç gece denize sıfır otel.", null, 3, null, null, hotelId, null, null,
                    "NONE", null, UUID.randomUUID(), null, "SUV");
            assertCode(() -> service.partnerCreate(user, org, r), "PACKAGE_INVALID", "carBranchName");
        }

        @Test
        void unknownCarCategory_isInvalid() {
            var r = new Request("Ege kaçamağı", "Üç gece denize sıfır otel.", null, 3, null, null, hotelId, null, null,
                    "NONE", null, UUID.randomUUID(), "Alsancak Şubesi", "TRUCK");
            assertCode(() -> service.partnerCreate(user, org, r), "PACKAGE_INVALID", "carCategory");
        }

        @Test
        void inactiveHotel_isInvalid() {
            when(hotelClient.getHotel(hotelId)).thenReturn(new HotelServiceClient.Envelope<>(
                    new HotelServiceClient.HotelDto(hotelId, "Deniz Oteli", "İzmir", "TR", 4, false, null, null)));
            assertCode(() -> service.partnerCreate(user, org, request("NONE", null)), "PACKAGE_INVALID", "hotelId");
        }

        @Test
        void partnerLimit_is409() {
            when(repository.countByOrganizationIdAndStatusNot(org, Status.ARCHIVED)).thenReturn(50L);
            assertCode(() -> service.partnerCreate(user, org, request("NONE", null)), "PACKAGE_LIMIT", null);
            verify(repository, never()).save(any());
        }

        @Test
        void withoutPackageManage_is403() {
            when(accessClient.check(user, org, "PACKAGE_MANAGE")).thenReturn(new AuthAccessClient.AccessDecision(false, List.of()));
            assertThatThrownBy(() -> service.partnerCreate(user, org, request("NONE", null)))
                    .isInstanceOf(AccessDeniedException.class);
        }

        @Test
        void adminCreate_isWayloDraft() {
            var created = service.adminCreate("ADMIN", user, request("NONE", null));
            assertThat(created.ownerType()).isEqualTo("WAYLO");
            assertThat(created.creatorName()).isEqualTo("Waylo");
            assertThat(created.organizationId()).isNull();
            assertThat(created.status()).isEqualTo("DRAFT");
            verifyNoInteractions(organizationClient);
        }

        @Test
        void adminEndpoints_requireAdminRole() {
            assertThatThrownBy(() -> service.adminCreate("CUSTOMER", user, request("NONE", null)))
                    .isInstanceOf(AccessDeniedException.class);
        }
    }

    @Nested
    class PartnerStates {

        @Test
        void submit_draftGoesToReview_andClearsReason() {
            var p = stored(OwnerType.PARTNER, Status.REJECTED);
            p.setRejectionReason("Fotoğraf eksik");
            var r = service.submit(user, org, p.getId());
            assertThat(r.status()).isEqualTo("PENDING_REVIEW");
            assertThat(r.rejectionReason()).isNull();
            assertThat(r.submittedAt()).isEqualTo(NOW);
        }

        @Test
        void submit_withEndedWindow_isInvalidStartTo() {
            var p = stored(OwnerType.PARTNER, Status.DRAFT);
            p.setStartTo(TODAY.minusDays(1));
            assertCode(() -> service.submit(user, org, p.getId()), "PACKAGE_INVALID", "startTo");
        }

        @Test
        void submit_fromPublished_isStateError() {
            var p = stored(OwnerType.PARTNER, Status.PUBLISHED);
            assertCode(() -> service.submit(user, org, p.getId()), "PACKAGE_STATE", null);
        }

        @Test
        void withdraw_fromPublished_goesToDraft() {
            var p = stored(OwnerType.PARTNER, Status.PUBLISHED);
            assertThat(service.withdraw(user, org, p.getId()).status()).isEqualTo("DRAFT");
        }

        @Test
        void withdraw_fromDraft_isStateError() {
            var p = stored(OwnerType.PARTNER, Status.DRAFT);
            assertCode(() -> service.withdraw(user, org, p.getId()), "PACKAGE_STATE", null);
        }

        @Test
        void update_inReview_isNotEditable() {
            var p = stored(OwnerType.PARTNER, Status.PENDING_REVIEW);
            assertCode(() -> service.partnerUpdate(user, org, p.getId(), request("NONE", null)), "PACKAGE_NOT_EDITABLE", null);
        }

        @Test
        void otherOrganizationsPackage_isNotFound() {
            var p = stored(OwnerType.PARTNER, Status.DRAFT);
            p.setOrganizationId(UUID.randomUUID());
            assertCode(() -> service.partnerGet(user, org, p.getId()), "PACKAGE_NOT_FOUND", null);
        }

        @Test
        void archive_isTerminal() {
            var p = stored(OwnerType.PARTNER, Status.PUBLISHED);
            service.partnerArchive(user, org, p.getId());
            assertThat(p.getStatus()).isEqualTo(Status.ARCHIVED);
            assertCode(() -> service.partnerArchive(user, org, p.getId()), "PACKAGE_STATE", null);
        }
    }

    @Nested
    class AdminStates {

        @Test
        void publish_approvesPartnerInReview() {
            var p = stored(OwnerType.PARTNER, Status.PENDING_REVIEW);
            var r = service.publish("ADMIN", p.getId());
            assertThat(r.status()).isEqualTo("PUBLISHED");
            assertThat(r.publishedAt()).isEqualTo(NOW);
        }

        @Test
        void publish_partnerDraft_isStateError() {
            var p = stored(OwnerType.PARTNER, Status.DRAFT);
            assertCode(() -> service.publish("ADMIN", p.getId()), "PACKAGE_STATE", null);
        }

        @Test
        void publish_wayloDraft_andUnpublish() {
            var p = stored(OwnerType.WAYLO, Status.DRAFT);
            assertThat(service.publish("ADMIN", p.getId()).status()).isEqualTo("PUBLISHED");
            assertThat(service.unpublish("ADMIN", p.getId()).status()).isEqualTo("DRAFT");
        }

        @Test
        void unpublish_partner_isStateError() {
            var p = stored(OwnerType.PARTNER, Status.PUBLISHED);
            assertCode(() -> service.unpublish("ADMIN", p.getId()), "PACKAGE_STATE", null);
        }

        @Test
        void reject_takesDownPublished_withReason() {
            var p = stored(OwnerType.PARTNER, Status.PUBLISHED);
            var r = service.reject("ADMIN", p.getId(), "Otel bilgisi güncel değil");
            assertThat(r.status()).isEqualTo("REJECTED");
            assertThat(r.rejectionReason()).isEqualTo("Otel bilgisi güncel değil");
        }

        @Test
        void reject_shortReason_isInvalid() {
            var p = stored(OwnerType.PARTNER, Status.PENDING_REVIEW);
            assertCode(() -> service.reject("ADMIN", p.getId(), "yok"), "PACKAGE_INVALID", "reason");
        }

        @Test
        void adminUpdate_publishedWaylo_isNotEditable() {
            var p = stored(OwnerType.WAYLO, Status.PUBLISHED);
            assertCode(() -> service.adminUpdate("ADMIN", p.getId(), request("NONE", null)), "PACKAGE_NOT_EDITABLE", null);
        }

        @Test
        void publicGet_unpublished_isNotFound() {
            var p = stored(OwnerType.WAYLO, Status.DRAFT);
            assertCode(() -> service.publicGet(p.getId()), "PACKAGE_NOT_FOUND", null);
        }

        @Test
        void orderCount_comesFromConfirmedOrders() {
            var p = stored(OwnerType.PARTNER, Status.PENDING_REVIEW);
            when(orderRepository.countByCuratedPackageIds(eq(List.of(p.getId())), eq(CuratedPackageService.SOLD_STATUSES)))
                    .thenReturn(List.<Object[]>of(new Object[]{p.getId(), 3L}));
            assertThat(service.publish("ADMIN", p.getId()).orderCount()).isEqualTo(3L);
        }
    }

    @Nested
    class ReviewEvents {

        private final com.waylo.packagebookingservice.event.CuratedPackageEventPublisher events =
                mock(com.waylo.packagebookingservice.event.CuratedPackageEventPublisher.class);
        private CuratedPackageService withEvents;

        @BeforeEach
        void init() {
            withEvents = new CuratedPackageService(repository, orderRepository, hotelClient, organizationClient, accessClient,
                    Clock.fixed(NOW, IST), events);
        }

        private com.waylo.packagebookingservice.event.CuratedPackageReviewedEvent captured() {
            var captor = ArgumentCaptor.forClass(com.waylo.packagebookingservice.event.CuratedPackageReviewedEvent.class);
            verify(events).publishReviewed(captor.capture());
            return captor.getValue();
        }

        @Test
        void approve_publishesPublished() {
            var p = stored(OwnerType.PARTNER, Status.PENDING_REVIEW);
            withEvents.publish("ADMIN", p.getId());
            var e = captured();
            assertThat(e.getDecision()).isEqualTo("PUBLISHED");
            assertThat(e.getReason()).isNull();
            assertThat(e.getPackageId()).isEqualTo(p.getId());
            assertThat(e.getOrganizationId()).isEqualTo(org);
            assertThat(e.getTitle()).isEqualTo("Ege kaçamağı");
            assertThat(e.getEventType()).isEqualTo("CURATED_PACKAGE_REVIEWED");
        }

        @Test
        void rejectInReview_publishesRejected() {
            var p = stored(OwnerType.PARTNER, Status.PENDING_REVIEW);
            withEvents.reject("ADMIN", p.getId(), "Fotoğraflar eksik");
            var e = captured();
            assertThat(e.getDecision()).isEqualTo("REJECTED");
            assertThat(e.getReason()).isEqualTo("Fotoğraflar eksik");
        }

        @Test
        void rejectPublished_publishesTakenDown() {
            var p = stored(OwnerType.PARTNER, Status.PUBLISHED);
            withEvents.reject("ADMIN", p.getId(), "Otel satışa kapandı");
            assertThat(captured().getDecision()).isEqualTo("TAKEN_DOWN");
        }

        @Test
        void wayloPublishAndUnpublish_publishNothing() {
            var p = stored(OwnerType.WAYLO, Status.DRAFT);
            withEvents.publish("ADMIN", p.getId());
            withEvents.unpublish("ADMIN", p.getId());
            verifyNoInteractions(events);
        }

        @Test
        void failedTransition_publishesNothing() {
            var p = stored(OwnerType.PARTNER, Status.DRAFT);
            assertCode(() -> withEvents.publish("ADMIN", p.getId()), "PACKAGE_STATE", null);
            assertCode(() -> withEvents.reject("ADMIN", p.getId(), "Gerekçe yeterli"), "PACKAGE_STATE", null);
            verifyNoInteractions(events);
        }
    }

    @Nested
    class OrderLink {

        @Test
        void requirePublished_rejectsDraftAndUnknown() {
            var p = stored(OwnerType.WAYLO, Status.DRAFT);
            assertCode(() -> service.requirePublished(p.getId()), "PACKAGE_UNAVAILABLE", null);
            UUID unknown = UUID.randomUUID();
            when(repository.findById(unknown)).thenReturn(Optional.empty());
            assertCode(() -> service.requirePublished(unknown), "PACKAGE_UNAVAILABLE", null);
        }

        @Test
        void requirePublished_acceptsPublished() {
            var p = stored(OwnerType.WAYLO, Status.PUBLISHED);
            service.requirePublished(p.getId());
        }

        @Test
        void packageOrder_withUnavailablePackage_failsBeforeAnyHold() {
            HotelHoldClient hotelHolds = mock(HotelHoldClient.class);
            CarHoldClient carHolds = mock(CarHoldClient.class);
            OrderServiceImpl orders = new OrderServiceImpl(orderRepository, mock(OrderItemRepository.class),
                    mock(OrderEventPublisher.class), hotelHolds, carHolds,
                    mock(com.waylo.packagebookingservice.client.BusHoldClient.class), mock(FlightHoldClient.class),
                    UUID.randomUUID().toString(), mock(PaymentEscrowClient.class), mock(VoucherService.class),
                    new PricingApplier(mock(PricingClient.class)), new CancellationPolicyResolver("", "", "", "", "", ""),
                    mock(com.waylo.packagebookingservice.repository.OrderSplitRepository.class),
                    mock(com.waylo.packagebookingservice.repository.OrderSplitShareRepository.class),
                    mock(com.waylo.packagebookingservice.client.CrmClient.class),
                    mock(com.waylo.packagebookingservice.client.CheckinClient.class));
            orders.setCuratedPackageService(service);
            var p = stored(OwnerType.PARTNER, Status.REJECTED);
            var item = new PackageOrderCreateRequest.Item(OrderItemVertical.HOTEL, UUID.randomUUID(), null, null, null, null,
                    null, null, null, null, null, null, null, null, null, null, null, null, null, null, "Ayşe", "Yılmaz", null);
            var request = new PackageOrderCreateRequest(List.of(item), null, null, null, p.getId());

            assertCode(() -> orders.createPackageOrder(user, request), "PACKAGE_UNAVAILABLE", null);
            verifyNoInteractions(hotelHolds, carHolds);
        }
    }
}
