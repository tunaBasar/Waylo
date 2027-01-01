package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.BusHoldClient;
import com.waylo.packagebookingservice.client.CarHoldClient;
import com.waylo.packagebookingservice.client.CrmClient;
import com.waylo.packagebookingservice.client.FlightHoldClient;
import com.waylo.packagebookingservice.client.HotelHoldClient;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.client.PaymentShareClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderSplit;
import com.waylo.packagebookingservice.domain.OrderSplitShare;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.domain.SplitConsentCode;
import com.waylo.packagebookingservice.domain.SplitShareStatus;
import com.waylo.packagebookingservice.domain.SplitStatus;
import com.waylo.packagebookingservice.dto.SplitDtos;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.event.SplitCompletedEvent;
import com.waylo.packagebookingservice.event.SplitConsentCodeEvent;
import com.waylo.packagebookingservice.event.SplitEvent;
import com.waylo.packagebookingservice.event.SplitExpiredEvent;
import com.waylo.packagebookingservice.event.SplitInvitedEvent;
import com.waylo.packagebookingservice.event.SplitShareDeclinedEvent;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.OrderExpiredException;
import com.waylo.packagebookingservice.exception.SplitException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitRepository;
import com.waylo.packagebookingservice.repository.OrderSplitShareRepository;
import com.waylo.packagebookingservice.repository.SplitConsentCodeRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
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

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class SplitServiceTest {

    static final Instant NOW = Instant.parse("2026-11-29T10:00:00Z");

    @Mock OrderRepository orderRepository;
    @Mock OrderItemRepository orderItemRepository;
    @Mock OrderSplitRepository splitRepository;
    @Mock OrderSplitShareRepository shareRepository;
    @Mock SplitConsentCodeRepository codeRepository;
    @Mock CrmClient crmClient;
    @Mock PaymentShareClient paymentShareClient;
    @Mock PaymentEscrowClient paymentEscrowClient;
    @Mock HotelHoldClient hotelHoldClient;
    @Mock CarHoldClient carHoldClient;
    @Mock BusHoldClient busHoldClient;
    @Mock FlightHoldClient flightHoldClient;
    @Mock OrderService orderService;
    @Mock OrderEventPublisher eventPublisher;

    final UUID owner = UUID.randomUUID();
    final UUID friendA = UUID.randomUUID();
    final UUID friendB = UUID.randomUUID();
    final UUID stranger = UUID.randomUUID();
    final UUID orderId = UUID.randomUUID();
    Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    SplitService service;
    Order order;
    OrderItem item;

    @BeforeEach
    void setUp() {
        service = newService(clock);
        order = new Order();
        order.setId(orderId);
        order.setCustomerId(owner);
        order.setCurrency("TRY");
        order.setTotalAmount(new BigDecimal("100.00"));
        order.setStatus(OrderStatus.PENDING);
        order.setHoldExpiresAt(NOW.plus(Duration.ofMinutes(10)));
        org.springframework.test.util.ReflectionTestUtils.setField(order, "createdAt", NOW.minus(Duration.ofHours(1)));
        item = new OrderItem();
        item.setId(UUID.randomUUID());
        item.setOrderId(orderId);
        item.setVertical(OrderItemVertical.HOTEL);
        item.setFulfillmentRef(UUID.randomUUID());
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item));
        when(crmClient.checkFriends(any(), anyString())).thenReturn(new CrmClient.Envelope<>(true, new CrmClient.FriendCheck(true, List.of()), null));
        when(crmClient.displayNames(anyString())).thenReturn(new CrmClient.Envelope<>(true, Map.of(owner.toString(), "Ece K."), null));
        when(codeRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(codeRepository.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
    }

    private SplitService newService(Clock c) {
        return new SplitService(orderRepository, orderItemRepository, splitRepository, shareRepository, codeRepository, crmClient,
                paymentShareClient, hotelHoldClient, carHoldClient, busHoldClient, flightHoldClient,
                orderService, eventPublisher, c, 1440);
    }

    // ---------------------------------------------------------------- share math

    @Test
    void equalShares_remainderGoesToOwner() {
        assertThat(SplitService.equalShares(new BigDecimal("100.00"), 3))
                .containsExactly(new BigDecimal("33.34"), new BigDecimal("33.33"), new BigDecimal("33.33"));
        assertThat(SplitService.equalShares(new BigDecimal("0.05"), 3))
                .containsExactly(new BigDecimal("0.03"), new BigDecimal("0.01"), new BigDecimal("0.01"));
        assertThat(SplitService.equalShares(new BigDecimal("100.00"), 4))
                .containsExactly(new BigDecimal("25.00"), new BigDecimal("25.00"), new BigDecimal("25.00"), new BigDecimal("25.00"));
    }

    @Test
    void equalShares_sumIsAlwaysTheTotal() {
        for (String t : List.of("999.99", "1.00", "0.01", "1234.57")) {
            for (int n = 2; n <= 10; n++) {
                BigDecimal total = new BigDecimal(t);
                List<BigDecimal> s = SplitService.equalShares(total, n);
                assertThat(s.stream().reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo(total);
                assertThat(s.get(0)).isGreaterThanOrEqualTo(s.get(n - 1));
                assertThat(s.get(0).subtract(s.get(n - 1))).isLessThan(new BigDecimal("0.01").multiply(BigDecimal.valueOf(n)));
            }
        }
    }

    // ---------------------------------------------------------------- create

    @Test
    @SuppressWarnings("unchecked")
    void create_ownerAndFriends_sharesHoldsExtendedInvitesPublished() {
        SplitDtos.SplitResponse r = service.create(owner, orderId, List.of(friendA, friendB));

        ArgumentCaptor<List<OrderSplitShare>> shares = ArgumentCaptor.forClass(List.class);
        verify(shareRepository).saveAll(shares.capture());
        assertThat(shares.getValue()).extracting(OrderSplitShare::getAmount)
                .containsExactly(new BigDecimal("33.34"), new BigDecimal("33.33"), new BigDecimal("33.33"));
        assertThat(shares.getValue()).extracting(OrderSplitShare::getStatus)
                .containsExactly(SplitShareStatus.ACCEPTED, SplitShareStatus.INVITED, SplitShareStatus.INVITED);
        Instant deadline = NOW.minus(Duration.ofHours(1)).plus(Duration.ofHours(24)); // order.createdAt + window
        verify(hotelHoldClient).extend(item.getFulfillmentRef(), new HotelHoldClient.ExtendRequest(deadline));
        assertThat(order.getHoldExpiresAt()).isEqualTo(deadline);
        ArgumentCaptor<SplitEvent> ev = ArgumentCaptor.forClass(SplitEvent.class);
        verify(eventPublisher, times(2)).publishSplit(ev.capture());
        assertThat(ev.getAllValues()).allMatch(e -> e instanceof SplitInvitedEvent);
        assertThat(ev.getAllValues()).extracting(SplitEvent::getRecipientId).containsExactly(friendA, friendB);
        assertThat(ev.getAllValues().get(0).getOwnerDisplayName()).isEqualTo("Ece K.");
        assertThat(ev.getAllValues().get(0).getDeadlineAt()).isEqualTo(deadline);
        assertThat(r.status()).isEqualTo("OPEN");
        assertThat(r.myShareId()).isEqualTo(shares.getValue().get(0).getId());
    }

    @Test
    void create_withParts_weightedSharesPartsStoredAndInvitationCarriesThem() {
        // total 100.00, owner 1 + friendA 3 + friendB 1 = 5 people: 20 / 60 / 20
        SplitDtos.SplitResponse r = service.create(owner, orderId, List.of(friendA, friendB), null, Map.of(friendA, 3));
        ArgumentCaptor<List<OrderSplitShare>> shares = ArgumentCaptor.forClass(List.class);
        verify(shareRepository).saveAll(shares.capture());
        assertThat(shares.getValue()).extracting(OrderSplitShare::getAmount)
                .containsExactly(new BigDecimal("20.00"), new BigDecimal("60.00"), new BigDecimal("20.00"));
        assertThat(shares.getValue()).extracting(OrderSplitShare::getParts).containsExactly(1, 3, 1);
        assertThat(r.shares()).extracting(SplitDtos.ShareView::parts).containsExactly(1, 3, 1);
        ArgumentCaptor<SplitEvent> ev = ArgumentCaptor.forClass(SplitEvent.class);
        verify(eventPublisher, times(2)).publishSplit(ev.capture());
        assertThat(ev.getAllValues()).extracting(SplitEvent::getShareParts).containsExactly(3, 1);
    }

    @Test
    void create_partsInvalid_422BeforeAnythingHappens() {
        assertCode(() -> service.create(owner, orderId, List.of(friendA), 5, Map.of(friendA, 6)), "SPLIT_PARTS_INVALID"); // 11 people
        assertCode(() -> service.create(owner, orderId, List.of(friendA), 0, null), "SPLIT_PARTS_INVALID");
        assertCode(() -> service.create(owner, orderId, List.of(friendA), null, Map.of(friendA, 10)), "SPLIT_PARTS_INVALID");
        assertCode(() -> service.create(owner, orderId, List.of(friendA), null, Map.of(friendB, 2)), "SPLIT_PARTS_INVALID"); // not invited
        verify(shareRepository, never()).saveAll(any());
    }

    @Test
    void weightedShares_property_sumExactEqualIsUnchangedEveryShareAtLeastTenth() {
        java.util.Random rnd = new java.util.Random(145);
        for (int run = 0; run < 20000; run++) {
            BigDecimal total = BigDecimal.valueOf(1 + rnd.nextInt(5_000_000), 2);
            int people = 2 + rnd.nextInt(9);
            List<Integer> parts = new java.util.ArrayList<>();
            int left = SplitService.MAX_PARTS_SUM;
            for (int i = 0; i < people && left - (people - i - 1) >= 1; i++) {
                int p = 1 + rnd.nextInt(Math.min(9, left - (people - i - 1)));
                parts.add(p);
                left -= p;
            }
            if (parts.size() < 2) continue;
            List<BigDecimal> w = SplitService.weightedShares(total, parts);
            assertThat(w.stream().reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo(total);
            BigDecimal tenth = total.divide(BigDecimal.TEN, 2, java.math.RoundingMode.FLOOR);
            assertThat(w).allMatch(x -> x.scale() == 2 && x.compareTo(tenth) >= 0);
            List<Integer> ones = java.util.Collections.nCopies(parts.size(), 1);
            assertThat(SplitService.weightedShares(total, ones)).isEqualTo(SplitService.equalShares(total, parts.size()));
        }
    }

    @Test
    void create_deadlineCountsFromOrderCreation_andIsConfigurable() {
        SplitService shortOne = new SplitService(orderRepository, orderItemRepository, splitRepository, shareRepository, codeRepository,
                crmClient, paymentShareClient, hotelHoldClient, carHoldClient, busHoldClient, flightHoldClient,
                orderService, eventPublisher, clock, 2);
        org.springframework.test.util.ReflectionTestUtils.setField(order, "createdAt", NOW);
        SplitDtos.SplitResponse r = shortOne.create(owner, orderId, List.of(friendA));
        assertThat(r.deadlineAt()).isEqualTo(NOW.plus(Duration.ofMinutes(2)));
        verify(hotelHoldClient).extend(item.getFulfillmentRef(), new HotelHoldClient.ExtendRequest(NOW.plus(Duration.ofMinutes(2))));
    }

    @Test
    void create_windowAlmostOver_orderNotSplittable() {
        SplitService shortOne = new SplitService(orderRepository, orderItemRepository, splitRepository, shareRepository, codeRepository,
                crmClient, paymentShareClient, hotelHoldClient, carHoldClient, busHoldClient, flightHoldClient,
                orderService, eventPublisher, clock, 2);
        org.springframework.test.util.ReflectionTestUtils.setField(order, "createdAt", NOW.minusSeconds(61)); // deadline in 59 s
        assertCode(() -> shortOne.create(owner, orderId, List.of(friendA)), "ORDER_NOT_SPLITTABLE");
        verifyNoInteractions(hotelHoldClient);
        verify(splitRepository, never()).save(any());
    }

    @Test
    void create_thirdOpenSplit_refusedBeforeAnyHoldIsExtended() {
        // abuse check 01.01.2027: a split holds its stock up to 24 h, an owner may have only 2 open splits
        OpenOrderLimit limit = mock(OpenOrderLimit.class);
        doThrow(new com.waylo.packagebookingservice.exception.BusinessRuleException(OpenOrderLimit.SPLIT_CODE, OpenOrderLimit.splitText(2)))
                .when(limit).checkSplit(owner);
        service.setOpenOrderLimit(limit);
        assertThatThrownBy(() -> service.create(owner, orderId, List.of(friendA)))
                .isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.BusinessRuleException.class,
                        e -> assertThat(e.getRuleCode()).isEqualTo("TOO_MANY_OPEN_SPLITS"));
        verifyNoInteractions(hotelHoldClient);
        verify(splitRepository, never()).save(any());
    }

    @Test
    void create_errors() {
        assertThatThrownBy(() -> service.create(friendA, orderId, List.of(friendB))).isInstanceOf(AccessDeniedException.class);
        assertCode(() -> service.create(owner, orderId, List.of()), "SPLIT_PARTICIPANTS_INVALID");
        assertCode(() -> service.create(owner, orderId, List.of(owner)), "SPLIT_PARTICIPANTS_INVALID");
        assertCode(() -> service.create(owner, orderId, List.of(friendA, friendA)), "SPLIT_PARTICIPANTS_INVALID");
        List<UUID> ten = new ArrayList<>();
        for (int i = 0; i < 10; i++) ten.add(UUID.randomUUID());
        assertCode(() -> service.create(owner, orderId, ten), "SPLIT_PARTICIPANTS_INVALID");

        when(splitRepository.existsById(orderId)).thenReturn(true);
        assertCode(() -> service.create(owner, orderId, List.of(friendA)), "SPLIT_EXISTS");
        when(splitRepository.existsById(orderId)).thenReturn(false);

        when(crmClient.checkFriends(any(), anyString())).thenReturn(new CrmClient.Envelope<>(true, new CrmClient.FriendCheck(false, List.of(friendA)), null));
        assertCode(() -> service.create(owner, orderId, List.of(friendA)), "SPLIT_NOT_FRIENDS");

        order.setStatus(OrderStatus.CONFIRMED);
        assertCode(() -> service.create(owner, orderId, List.of(friendA)), "ORDER_NOT_SPLITTABLE");
        assertReason(OrderStatus.CONFIRMED, "NOT_AWAITING_PAYMENT");
        assertReason(OrderStatus.CANCELLED, "NOT_AWAITING_PAYMENT");
        assertReason(OrderStatus.EXPIRED, "HOLD_EXPIRED");
        verify(splitRepository, never()).save(any());
    }

    private void assertReason(OrderStatus status, String reason) {
        order.setStatus(status);
        assertThatThrownBy(() -> service.create(owner, orderId, List.of(friendA)))
                .isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.BusinessRuleException.class, e -> {
                    assertThat(e.getRuleCode()).isEqualTo("ORDER_NOT_SPLITTABLE");
                    assertThat(e.getDetails()).containsEntry("reason", reason);
                });
    }

    @Test
    void create_expiredHoldOfPendingOrder_reasonHoldExpired() {
        order.setHoldExpiresAt(NOW.minusSeconds(5));
        assertThatThrownBy(() -> service.create(owner, orderId, List.of(friendA)))
                .isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.BusinessRuleException.class,
                        e -> assertThat(e.getDetails()).containsEntry("reason", "HOLD_EXPIRED"));
    }

    @Test
    void create_holdRefused_409AndOrderStaysNormal() {
        Instant before = order.getHoldExpiresAt();
        when(hotelHoldClient.extend(any(), any())).thenThrow(new RuntimeException("409 HOLD_EXTENSION_TOO_LONG"));
        assertCode(() -> service.create(owner, orderId, List.of(friendA)), "SPLIT_HOLD_UNAVAILABLE");
        assertThat(order.getHoldExpiresAt()).isEqualTo(before);
        verify(splitRepository, never()).save(any());
        verify(shareRepository, never()).saveAll(any());
    }

    @Test
    void create_crmDown_503() {
        when(crmClient.checkFriends(any(), anyString())).thenThrow(new RuntimeException("down"));
        assertThatThrownBy(() -> service.create(owner, orderId, List.of(friendA)))
                .isInstanceOfSatisfying(SplitException.class, e -> assertThat(e.getStatus()).isEqualTo(503));
    }

    // ---------------------------------------------------------------- fixture for an existing split

    OrderSplit split;
    OrderSplitShare ownerShare, shareA, shareB;

    private void existingSplit() {
        split = new OrderSplit();
        split.setOrderId(orderId);
        split.setOwnerId(owner);
        split.setStatus(SplitStatus.OPEN);
        split.setDeadlineAt(NOW.plus(Duration.ofHours(20)));
        ownerShare = share(owner, "33.34", SplitShareStatus.ACCEPTED);
        shareA = share(friendA, "33.33", SplitShareStatus.INVITED);
        shareB = share(friendB, "33.33", SplitShareStatus.INVITED);
        ownerShare.setCreatedAt(NOW);
        shareA.setCreatedAt(NOW.plusMillis(1));
        shareB.setCreatedAt(NOW.plusMillis(2));
        when(splitRepository.findById(orderId)).thenReturn(Optional.of(split));
        when(splitRepository.findByIdForUpdate(orderId)).thenReturn(Optional.of(split));
        when(splitRepository.findByIdForUpdateSkipLocked(orderId)).thenReturn(Optional.of(split));
        when(shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId)).thenReturn(List.of(ownerShare, shareA, shareB));
    }

    private OrderSplitShare share(UUID participant, String amount, SplitShareStatus status) {
        OrderSplitShare s = new OrderSplitShare();
        s.setId(UUID.randomUUID());
        s.setOrderId(orderId);
        s.setParticipantId(participant);
        s.setAmount(new BigDecimal(amount));
        s.setCurrency("TRY");
        s.setStatus(status);
        when(shareRepository.findById(s.getId())).thenReturn(Optional.of(s));
        return s;
    }

    // ---------------------------------------------------------------- accept / decline / reassign / cancel

    @Test
    void accept_invitedBecomesAccepted_idempotent_ownOnly() {
        existingSplit();
        service.accept(friendA, orderId, shareA.getId());
        assertThat(shareA.getStatus()).isEqualTo(SplitShareStatus.ACCEPTED);
        service.accept(friendA, orderId, shareA.getId());
        assertThat(shareA.getStatus()).isEqualTo(SplitShareStatus.ACCEPTED);
        assertThatThrownBy(() -> service.accept(friendB, orderId, shareA.getId())).isInstanceOf(AccessDeniedException.class);
        shareB.setStatus(SplitShareStatus.DECLINED);
        assertCode(() -> service.accept(friendB, orderId, shareB.getId()), "SHARE_STATE_INVALID");
    }

    @Test
    void actions_afterDeadlineOrClosed_splitNotOpen() {
        existingSplit();
        split.setDeadlineAt(NOW.minusSeconds(1));
        assertCode(() -> service.accept(friendA, orderId, shareA.getId()), "SPLIT_NOT_OPEN");
        split.setDeadlineAt(NOW.plusSeconds(60));
        split.setStatus(SplitStatus.EXPIRED);
        assertCode(() -> service.decline(friendA, orderId, shareA.getId()), "SPLIT_NOT_OPEN");
        assertCode(() -> service.cancel(owner, orderId), "SPLIT_NOT_OPEN");
    }

    @Test
    void decline_publishesToOwner_ownerCannotDecline() {
        existingSplit();
        service.decline(friendA, orderId, shareA.getId());
        assertThat(shareA.getStatus()).isEqualTo(SplitShareStatus.DECLINED);
        ArgumentCaptor<SplitEvent> ev = ArgumentCaptor.forClass(SplitEvent.class);
        verify(eventPublisher).publishSplit(ev.capture());
        assertThat(ev.getValue()).isInstanceOf(SplitShareDeclinedEvent.class);
        assertThat(ev.getValue().getRecipientId()).isEqualTo(owner);
        assertCode(() -> service.decline(owner, orderId, ownerShare.getId()), "SHARE_STATE_INVALID");
    }

    @Test
    void reassign_toOwnerAccepted_toFriendInvited_errors() {
        existingSplit();
        assertCode(() -> service.reassign(owner, orderId, shareA.getId(), owner), "SHARE_STATE_INVALID");
        shareA.setStatus(SplitShareStatus.DECLINED);
        assertThatThrownBy(() -> service.reassign(friendB, orderId, shareA.getId(), friendB)).isInstanceOf(AccessDeniedException.class);
        assertCode(() -> service.reassign(owner, orderId, shareA.getId(), friendB), "SPLIT_PARTICIPANTS_INVALID");

        UUID friendC = UUID.randomUUID();
        service.reassign(owner, orderId, shareA.getId(), friendC);
        assertThat(shareA.getParticipantId()).isEqualTo(friendC);
        assertThat(shareA.getStatus()).isEqualTo(SplitShareStatus.INVITED);
        verify(eventPublisher).publishSplit(any(SplitInvitedEvent.class));

        shareB.setStatus(SplitShareStatus.DECLINED);
        service.reassign(owner, orderId, shareB.getId(), owner);
        assertThat(shareB.getParticipantId()).isEqualTo(owner);
        assertThat(shareB.getStatus()).isEqualTo(SplitShareStatus.ACCEPTED);
    }

    @Test
    void reassign_notFriend_422() {
        existingSplit();
        shareA.setStatus(SplitShareStatus.DECLINED);
        when(crmClient.checkFriends(any(), anyString())).thenReturn(new CrmClient.Envelope<>(true, new CrmClient.FriendCheck(false, List.of(stranger)), null));
        assertCode(() -> service.reassign(owner, orderId, shareA.getId(), stranger), "SPLIT_NOT_FRIENDS");
    }

    @Test
    void cancel_ownerOnly_refundsPaidSharesAndCancelsOrder() {
        existingSplit();
        assertThatThrownBy(() -> service.cancel(friendA, orderId)).isInstanceOf(AccessDeniedException.class);
        shareA.setStatus(SplitShareStatus.PAID);
        shareA.setPayerId(friendA);
        service.cancel(owner, orderId);
        verify(paymentShareClient).refundShareIntents(orderId);
        verifyNoInteractions(paymentEscrowClient);
        verify(orderService).cancelForSplit(orderId);
        assertThat(shareA.getStatus()).isEqualTo(SplitShareStatus.REFUNDED);
        assertThat(split.getStatus()).isEqualTo(SplitStatus.CANCELLED);
    }

    @Test
    void cancel_nothingPaid_noRefundCall() {
        existingSplit();
        service.cancel(owner, orderId);
        verifyNoInteractions(paymentShareClient, paymentEscrowClient);
        verify(orderService).cancelForSplit(orderId);
    }

    @Test
    void cancel_refusedForAPickedUpCar_3112() {
        existingSplit();
        item.setVertical(com.waylo.packagebookingservice.domain.OrderItemVertical.CAR);
        item.setPickedUpAt(java.time.Instant.now());
        assertCode(() -> service.cancel(owner, orderId), "RENTAL_PICKED_UP");
        verify(orderService, never()).cancelForSplit(orderId);
    }

    // ---------------------------------------------------------------- pay my share

    @Test
    void payOwnShare_acceptedCreatesIntent_otherStatesRejected() {
        existingSplit();
        UUID intent = UUID.randomUUID();
        when(paymentShareClient.createShareIntent(eq(orderId), any()))
                .thenReturn(new PaymentShareClient.Envelope<>(true, new PaymentShareClient.ShareIntentDto(intent, null, new BigDecimal("33.34"), "TRY"), null));
        SplitDtos.ShareIntentResponse r = service.createPaymentIntent(owner, orderId, ownerShare.getId(), null);
        assertThat(r.intentId()).isEqualTo(intent);
        verify(paymentShareClient).createShareIntent(orderId,
                new PaymentShareClient.ShareIntentRequest(ownerShare.getId(), owner, new BigDecimal("33.34"), "TRY",
                        new BigDecimal("0.00")));
        assertThat(ownerShare.getPayerId()).isEqualTo(owner);
        assertThat(ownerShare.getPaymentIntentId()).isEqualTo(intent);

        assertCode(() -> service.createPaymentIntent(friendA, orderId, shareA.getId(), null), "SHARE_STATE_INVALID"); // INVITED
        shareA.setStatus(SplitShareStatus.PAID);
        assertCode(() -> service.createPaymentIntent(friendA, orderId, shareA.getId(), null), "SHARE_ALREADY_PAID");
        assertThatThrownBy(() -> service.createPaymentIntent(stranger, orderId, shareB.getId(), "123456")).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void payOwnShare_participantSendsOffsetOfTheSharesBefore() {
        existingSplit();
        shareB.setStatus(SplitShareStatus.ACCEPTED);
        when(paymentShareClient.createShareIntent(eq(orderId), any()))
                .thenReturn(new PaymentShareClient.Envelope<>(true, new PaymentShareClient.ShareIntentDto(UUID.randomUUID(), null, null, null), null));
        service.createPaymentIntent(friendB, orderId, shareB.getId(), null);
        verify(paymentShareClient).createShareIntent(orderId,
                new PaymentShareClient.ShareIntentRequest(shareB.getId(), friendB, new BigDecimal("33.33"), "TRY",
                        new BigDecimal("66.67")));
    }

    @Test
    void shareOffset_equalCreatedAt_ordersById_andTilesTheTotal() {
        OrderSplitShare a = new OrderSplitShare();
        a.setId(UUID.fromString("00000000-0000-0000-0000-00000000000b"));
        a.setAmount(new BigDecimal("33.34")); // owner, remainder
        a.setCreatedAt(NOW);
        OrderSplitShare b = new OrderSplitShare();
        b.setId(UUID.fromString("00000000-0000-0000-0000-00000000000a"));
        b.setAmount(new BigDecimal("33.33"));
        b.setCreatedAt(NOW);
        OrderSplitShare c = new OrderSplitShare();
        c.setId(UUID.fromString("00000000-0000-0000-0000-00000000000c"));
        c.setAmount(new BigDecimal("33.33"));
        c.setCreatedAt(NOW);
        List<OrderSplitShare> shares = List.of(a, b, c);
        assertThat(SplitService.shareOffset(shares, b.getId())).isEqualTo(new BigDecimal("0.00"));
        assertThat(SplitService.shareOffset(shares, a.getId())).isEqualTo(new BigDecimal("33.33"));
        assertThat(SplitService.shareOffset(shares, c.getId())).isEqualTo(new BigDecimal("66.67"));
        assertThat(SplitService.shareOffset(shares, c.getId()).add(c.getAmount())).isEqualByComparingTo("100.00");
    }

    @Test
    void payOthersShare_withoutCode_422() {
        existingSplit();
        assertCode(() -> service.createPaymentIntent(owner, orderId, shareA.getId(), null), "CONSENT_CODE_REQUIRED");
        assertCode(() -> service.createPaymentIntent(owner, orderId, shareA.getId(), " "), "CONSENT_CODE_REQUIRED");
    }

    // ---------------------------------------------------------------- consent codes

    private String requestCode(UUID payer, OrderSplitShare share) {
        reset(eventPublisher);
        service.requestConsent(payer, orderId, share.getId());
        ArgumentCaptor<SplitEvent> ev = ArgumentCaptor.forClass(SplitEvent.class);
        verify(eventPublisher).publishSplit(ev.capture());
        SplitConsentCodeEvent e = (SplitConsentCodeEvent) ev.getValue();
        assertThat(e.getRecipientId()).isEqualTo(share.getParticipantId());
        assertThat(e.getPayerId()).isEqualTo(payer);
        return e.getConsentCode();
    }

    private SplitConsentCode savedCode() {
        ArgumentCaptor<SplitConsentCode> c = ArgumentCaptor.forClass(SplitConsentCode.class);
        verify(codeRepository, atLeastOnce()).save(c.capture());
        return c.getAllValues().get(0);
    }

    @Test
    void consentRequest_sixDigitsHashedWithSaltNeverReturned() {
        existingSplit();
        SplitDtos.ConsentRequestResponse r = service.requestConsent(owner, orderId, shareA.getId());
        ArgumentCaptor<SplitEvent> ev = ArgumentCaptor.forClass(SplitEvent.class);
        verify(eventPublisher).publishSplit(ev.capture());
        String code = ((SplitConsentCodeEvent) ev.getValue()).getConsentCode();
        assertThat(code).matches("\\d{6}");
        SplitConsentCode row = savedCode();
        assertThat(row.getCodeHash()).isNotEqualTo(code).isEqualTo(SplitService.hash(row.getCodeSalt(), code));
        assertThat(row.getCodeSalt()).hasSize(32);
        assertThat(row.getExpiresAt()).isEqualTo(NOW.plus(Duration.ofMinutes(10)));
        assertThat(r.toString()).doesNotContain(code);
        assertThat(ev.getValue().toString()).doesNotContain(code);
    }

    @Test
    void consentRequest_errors_andSupersedesOldCode() {
        existingSplit();
        assertCode(() -> service.requestConsent(friendA, orderId, shareA.getId()), "CONSENT_NOT_NEEDED");
        assertThatThrownBy(() -> service.requestConsent(stranger, orderId, shareA.getId())).isInstanceOf(AccessDeniedException.class);
        shareB.setStatus(SplitShareStatus.DECLINED);
        assertCode(() -> service.requestConsent(owner, orderId, shareB.getId()), "SHARE_STATE_INVALID");
        shareB.setStatus(SplitShareStatus.PAID);
        assertCode(() -> service.requestConsent(owner, orderId, shareB.getId()), "SHARE_ALREADY_PAID");

        SplitConsentCode old = new SplitConsentCode();
        when(codeRepository.findFirstByShareIdAndPayerIdAndUsedAtIsNull(shareA.getId(), owner)).thenReturn(Optional.of(old));
        service.requestConsent(owner, orderId, shareA.getId());
        assertThat(old.getUsedAt()).isEqualTo(NOW);
        verify(codeRepository).saveAndFlush(old);
    }

    @Test
    void consentRequest_sixthRequestInAnHour_is429ConsentRequestLimit() {
        existingSplit();
        when(codeRepository.countByShareIdAndPayerIdAndCreatedAtAfter(eq(shareA.getId()), eq(owner), any())).thenReturn(5L);
        assertThatThrownBy(() -> service.requestConsent(owner, orderId, shareA.getId()))
                .isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.SplitException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(429);
                    assertThat(e.getCode()).isEqualTo("CONSENT_REQUEST_LIMIT");
                });
        verify(codeRepository, never()).save(any());
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void consentRequest_fourthRequestInAnHour_stillIssuesCode() {
        existingSplit();
        when(codeRepository.countByShareIdAndPayerIdAndCreatedAtAfter(eq(shareA.getId()), eq(owner), any())).thenReturn(4L);
        service.requestConsent(owner, orderId, shareA.getId());
        verify(codeRepository).save(any());
    }

    @Test
    void consentCode_correctCodePays_andIsSingleUse() {
        existingSplit();
        String code = requestCode(owner, shareA);
        SplitConsentCode row = savedCode();
        when(codeRepository.findFirstByShareIdAndPayerIdAndUsedAtIsNull(shareA.getId(), owner))
                .thenAnswer(i -> row.getUsedAt() == null ? Optional.of(row) : Optional.empty());
        UUID intent = UUID.randomUUID();
        when(paymentShareClient.createShareIntent(eq(orderId), any()))
                .thenReturn(new PaymentShareClient.Envelope<>(true, new PaymentShareClient.ShareIntentDto(intent, null, null, null), null));

        SplitDtos.ShareIntentResponse r = service.createPaymentIntent(owner, orderId, shareA.getId(), code);
        assertThat(r.intentId()).isEqualTo(intent);
        assertThat(r.amount()).isEqualByComparingTo("33.33");
        assertThat(row.getUsedAt()).isEqualTo(NOW);
        assertThat(shareA.getPayerId()).isEqualTo(owner);
        verify(paymentShareClient).createShareIntent(orderId,
                new PaymentShareClient.ShareIntentRequest(shareA.getId(), owner, new BigDecimal("33.33"), "TRY",
                        new BigDecimal("33.34")));

        assertCode(() -> service.createPaymentIntent(owner, orderId, shareA.getId(), code), "CONSENT_CODE_INVALID");
    }

    @Test
    void consentCode_wrongCountsAttempts_lockedAfterFive() {
        existingSplit();
        String code = requestCode(friendB, shareA);
        SplitConsentCode row = savedCode();
        when(codeRepository.findFirstByShareIdAndPayerIdAndUsedAtIsNull(shareA.getId(), friendB)).thenReturn(Optional.of(row));
        String wrong = code.equals("000000") ? "000001" : "000000";
        for (int i = 1; i <= 5; i++) {
            assertCode(() -> service.createPaymentIntent(friendB, orderId, shareA.getId(), wrong), "CONSENT_CODE_INVALID");
            assertThat(row.getAttempts()).isEqualTo(i);
        }
        assertCode(() -> service.createPaymentIntent(friendB, orderId, shareA.getId(), code), "CONSENT_CODE_INVALID");
        assertThat(row.getAttempts()).isEqualTo(5);
        verifyNoInteractions(paymentShareClient);
    }

    @Test
    void consentCode_expiredAfterTenMinutes() {
        existingSplit();
        String code = requestCode(owner, shareA);
        SplitConsentCode row = savedCode();
        when(codeRepository.findFirstByShareIdAndPayerIdAndUsedAtIsNull(shareA.getId(), owner)).thenReturn(Optional.of(row));
        SplitService later = newService(Clock.fixed(NOW.plus(Duration.ofMinutes(10)), ZoneOffset.UTC));
        assertCode(() -> later.createPaymentIntent(owner, orderId, shareA.getId(), code), "CONSENT_CODE_INVALID");
        verifyNoInteractions(paymentShareClient);
    }

    @Test
    void consentCode_noActiveCode_invalid() {
        existingSplit();
        assertCode(() -> service.createPaymentIntent(owner, orderId, shareA.getId(), "123456"), "CONSENT_CODE_INVALID");
    }

    // ---------------------------------------------------------------- internal paid

    @Test
    void sharePaid_marksPaid_idempotent() {
        existingSplit();
        UUID intent = UUID.randomUUID();
        service.markSharePaid(orderId, shareA.getId(), intent, owner);
        assertThat(shareA.getStatus()).isEqualTo(SplitShareStatus.PAID);
        assertThat(shareA.getPayerId()).isEqualTo(owner);
        assertThat(shareA.getPaymentIntentId()).isEqualTo(intent);
        assertThat(shareA.getPaidAt()).isEqualTo(NOW);
        verify(shareRepository, times(1)).save(shareA);

        service.markSharePaid(orderId, shareA.getId(), intent, owner);
        verify(shareRepository, times(1)).save(shareA);
        verify(orderService, never()).markPaid(any());
        assertThat(split.getStatus()).isEqualTo(SplitStatus.OPEN);
    }

    @Test
    void sharePaid_lastShare_completesSplitAndRunsOrderPaid() {
        existingSplit();
        ownerShare.setStatus(SplitShareStatus.PAID);
        shareA.setStatus(SplitShareStatus.PAID);
        service.markSharePaid(orderId, shareB.getId(), UUID.randomUUID(), friendB);
        assertThat(split.getStatus()).isEqualTo(SplitStatus.COMPLETED);
        assertThat(split.getCompletedAt()).isEqualTo(NOW);
        verify(orderService).markPaid(orderId);
        ArgumentCaptor<SplitEvent> ev = ArgumentCaptor.forClass(SplitEvent.class);
        verify(eventPublisher, times(3)).publishSplit(ev.capture());
        assertThat(ev.getAllValues()).allMatch(e -> e instanceof SplitCompletedEvent);
        assertThat(ev.getAllValues()).extracting(SplitEvent::getRecipientId).containsExactlyInAnyOrder(owner, friendA, friendB);
        assertThat(ev.getAllValues().get(0).getRecipientIds()).hasSize(1); // one event per person, never notified twice
    }

    @Test
    void sharePaid_afterSplitEnded_orderExpired() {
        existingSplit();
        split.setStatus(SplitStatus.EXPIRED);
        assertThatThrownBy(() -> service.markSharePaid(orderId, shareA.getId(), UUID.randomUUID(), friendA))
                .isInstanceOf(OrderExpiredException.class);
        assertThat(shareA.getStatus()).isEqualTo(SplitShareStatus.INVITED);
    }

    // ---------------------------------------------------------------- expiry

    @Test
    void expireIfDue_refundsPaidCancelsOrderPublishesPerRecipient() {
        existingSplit();
        split.setDeadlineAt(NOW.minusSeconds(1));
        shareA.setStatus(SplitShareStatus.PAID);
        shareA.setPayerId(owner); // owner paid friendA's share with consent
        ownerShare.setStatus(SplitShareStatus.PAID);
        ownerShare.setPayerId(owner);

        assertThat(service.expireIfDue(orderId, NOW)).isTrue();
        assertThat(split.getStatus()).isEqualTo(SplitStatus.EXPIRED);
        verify(paymentShareClient, times(1)).refundShareIntents(orderId); // one call per order
        verifyNoInteractions(paymentEscrowClient);
        verify(orderService).cancelForSplit(orderId);
        assertThat(shareA.getStatus()).isEqualTo(SplitShareStatus.REFUNDED);
        assertThat(shareB.getStatus()).isEqualTo(SplitShareStatus.INVITED);

        ArgumentCaptor<SplitEvent> ev = ArgumentCaptor.forClass(SplitEvent.class);
        verify(eventPublisher, times(3)).publishSplit(ev.capture());
        assertThat(ev.getAllValues()).allMatch(e -> e instanceof SplitExpiredEvent);
        SplitEvent toOwner = ev.getAllValues().stream().filter(e -> e.getRecipientId().equals(owner)).findFirst().orElseThrow();
        assertThat(toOwner.getRefundAmount()).isEqualByComparingTo("66.67");
        SplitEvent toB = ev.getAllValues().stream().filter(e -> e.getRecipientId().equals(friendB)).findFirst().orElseThrow();
        assertThat(toB.getRefundAmount()).isNull();
    }

    @Test
    void expireIfDue_notDueOrNotOpen_noop() {
        existingSplit();
        assertThat(service.expireIfDue(orderId, NOW)).isFalse();
        split.setDeadlineAt(NOW.minusSeconds(1));
        split.setStatus(SplitStatus.COMPLETED);
        assertThat(service.expireIfDue(orderId, NOW)).isFalse();
        when(splitRepository.findByIdForUpdateSkipLocked(orderId)).thenReturn(Optional.empty());
        assertThat(service.expireIfDue(orderId, NOW)).isFalse();
        verifyNoInteractions(orderService, paymentShareClient);
    }

    @Test
    void expireIfDue_refundFails_nothingChanges() {
        existingSplit();
        split.setDeadlineAt(NOW.minusSeconds(1));
        shareA.setStatus(SplitShareStatus.PAID);
        when(paymentShareClient.refundShareIntents(any())).thenThrow(new RuntimeException("payment down"));
        assertThatThrownBy(() -> service.expireIfDue(orderId, NOW)).isInstanceOf(RuntimeException.class);
        assertThat(split.getStatus()).isEqualTo(SplitStatus.OPEN);
        verify(orderService, never()).cancelForSplit(any());
    }

    @Test
    void expiryJob_runsEveryOverdueSplit_failureDoesNotStopOthers() {
        SplitService svc = mock(SplitService.class);
        UUID a = UUID.randomUUID(), b = UUID.randomUUID();
        when(splitRepository.findOverdueOpenIds(eq(NOW), any())).thenReturn(List.of(a, b));
        when(svc.expireIfDue(a, NOW)).thenThrow(new RuntimeException("x"));
        when(svc.expireIfDue(b, NOW)).thenReturn(true);
        assertThat(new SplitExpiryJob(splitRepository, svc, clock, 100).expireDue()).isEqualTo(1);
    }

    // ---------------------------------------------------------------- reads

    @Test
    void get_membersOnly_withMyShare() {
        existingSplit();
        assertThat(service.get(friendA, orderId).myShareId()).isEqualTo(shareA.getId());
        assertThat(service.get(owner, orderId).shares()).hasSize(3);
        assertThatThrownBy(() -> service.get(stranger, orderId)).isInstanceOf(AccessDeniedException.class);
        assertThat(service.get(owner, UUID.randomUUID())).isNull(); // D135: no split is an empty answer, not 404
    }

    @Test
    void invitations_onlyOpenSplitsOfOthers() {
        existingSplit();
        item.setDescription("Otel · Oda · 01.12.2026-03.12.2026, 2 gece, 1 oda");
        when(shareRepository.findByParticipantIdAndStatusIn(eq(friendA), any())).thenReturn(List.of(shareA));
        when(splitRepository.findByOrderIdInAndStatus(any(), eq(SplitStatus.OPEN))).thenReturn(List.of(split));
        when(orderItemRepository.findByOrderIdIn(any())).thenReturn(List.of(item));
        when(orderRepository.findAllById(any())).thenReturn(List.of(order));
        List<SplitDtos.InvitationResponse> list = service.invitations(friendA);
        assertThat(list).hasSize(1);
        assertThat(list.get(0).ownerDisplayName()).isEqualTo("Ece K.");
        assertThat(list.get(0).myShareAmount()).isEqualByComparingTo("33.33");
        assertThat(list.get(0).items()).containsExactly(item.getDescription());

        when(shareRepository.findByParticipantIdAndStatusIn(eq(owner), any())).thenReturn(List.of(ownerShare));
        assertThat(service.invitations(owner)).isEmpty();
    }

    private static void assertCode(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, String code) {
        assertThatThrownBy(call).satisfies(t -> {
            String actual = t instanceof BusinessRuleException b ? b.getRuleCode()
                    : t instanceof SplitException s ? s.getCode() : t.getClass().getSimpleName();
            assertThat(actual).isEqualTo(code);
        });
    }
}
