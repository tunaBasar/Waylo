package com.waylo.packagebookingservice.service;

import org.mockito.ArgumentCaptor;
import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.Voucher;
import com.waylo.packagebookingservice.domain.VoucherStatus;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.PaymentUnavailableException;
import com.waylo.packagebookingservice.exception.VoucherException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.VoucherRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.concurrent.locks.ReentrantLock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * Unit level. The pessimistic row lock is simulated by a ReentrantLock taken in findByIdForUpdate and released when the
 * fake transaction manager commits/rolls back (rollback also restores the voucher snapshot). This proves the service
 * logic is correct IF the DB serializes on the row lock; the real SELECT ... FOR UPDATE is not exercised because the
 * module has no DB test setup (no Testcontainers/H2). Needs live verification.
 */
class VoucherRedemptionServiceTest {

    static final String SECRET = "unit-test-secret-unit-test-secret-1234";

    VoucherRepository voucherRepo = mock(VoucherRepository.class);
    OrderItemRepository itemRepo = mock(OrderItemRepository.class);
    PaymentEscrowClient payment = mock(PaymentEscrowClient.class);
    AuthAccessClient auth = mock(AuthAccessClient.class);
    RedemptionAttemptLimiter limiter = mock(RedemptionAttemptLimiter.class);
    com.waylo.packagebookingservice.repository.OrderRepository orderRepo = mock(com.waylo.packagebookingservice.repository.OrderRepository.class);
    com.waylo.packagebookingservice.event.OrderEventPublisher publisher = mock(com.waylo.packagebookingservice.event.OrderEventPublisher.class);
    VoucherService vouchers;
    com.waylo.packagebookingservice.client.CarRentalPickupClient carPickup =
            mock(com.waylo.packagebookingservice.client.CarRentalPickupClient.class);
    com.waylo.packagebookingservice.client.BusBoardingClient busBoarding =
            mock(com.waylo.packagebookingservice.client.BusBoardingClient.class);
    VoucherRedemptionService service;

    final ReentrantLock rowLock = new ReentrantLock();
    final ThreadLocal<Object[]> snapshot = new ThreadLocal<>();
    Voucher voucher;
    OrderItem item;
    UUID user = UUID.randomUUID();
    UUID org = UUID.randomUUID();
    String payload;

    PlatformTransactionManager txm = new PlatformTransactionManager() {
        public TransactionStatus getTransaction(TransactionDefinition d) { return new SimpleTransactionStatus(); }
        public void commit(TransactionStatus s) { finish(false); }
        public void rollback(TransactionStatus s) { finish(true); }
        void finish(boolean rollback) {
            Object[] snap = snapshot.get();
            if (rollback && snap != null) {
                voucher.setStatus((VoucherStatus) snap[0]);
                voucher.setRedeemedAt((Instant) snap[1]);
            }
            snapshot.remove();
            if (rowLock.isHeldByCurrentThread()) rowLock.unlock();
        }
    };

    @BeforeEach
    void setUp() {
        vouchers = new VoucherService(voucherRepo, itemRepo, SECRET);
        service = new VoucherRedemptionService(voucherRepo, itemRepo, payment, auth, limiter, txm, orderRepo, publisher, carPickup, busBoarding, vouchers);
        item = new OrderItem();
        item.setId(UUID.randomUUID());
        item.setVertical(OrderItemVertical.HOTEL);
        item.setSupplierOrganizationId(org);
        item.setDescription("Deluxe");
        item.setUnitAmount(new BigDecimal("100.00"));
        item.setQuantity(1);
        item.setCurrency("USD");
        voucher = new Voucher();
        voucher.setId(UUID.randomUUID());
        voucher.setOrderItemId(item.getId());
        voucher.setCodeHash(VoucherService.hash(vouchers.deriveCode(voucher.getId())));
        voucher.setValidFrom(Instant.now().minus(Duration.ofHours(1)));
        voucher.setValidUntil(Instant.now().plus(Duration.ofHours(1)));
        payload = vouchers.payload(voucher.getId());

        when(voucherRepo.findByIdForUpdate(voucher.getId())).thenAnswer(inv -> {
            rowLock.lock();
            snapshot.set(new Object[] {voucher.getStatus(), voucher.getRedeemedAt()});
            return Optional.of(voucher);
        });
        when(voucherRepo.saveAndFlush(any(Voucher.class))).thenAnswer(inv -> inv.getArgument(0));
        when(itemRepo.findById(item.getId())).thenReturn(Optional.of(item));
        when(auth.check(any(), any(), any())).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_STAFF"), true, List.of()));
        when(limiter.isBlocked(any())).thenReturn(false);
        when(payment.release(item.getId())).thenReturn(new PaymentEscrowClient.Envelope<>(true,
                new PaymentEscrowClient.EscrowDto(item.getId(), new BigDecimal("90.00"), "USD", "RELEASED"), null));
    }

    // ---- SHORT-CODE-CONTRACT (D140)

    private String shortOf(Voucher v) {
        String code = vouchers.shortCode(v.getId());
        when(voucherRepo.findByShortCodeInOrganization(eq(org), eq(vouchers.shortHash(code)))).thenReturn(List.of(v));
        return code.substring(0, 4).toLowerCase() + "-" + code.substring(4);
    }

    @Test
    void d148_voucherOfAnotherHotelOfTheChain_isRefusedWithThatHotelsName_nothingRedeemed() {
        UUID hotelA = UUID.randomUUID(), hotelB = UUID.randomUUID();
        item.setHotelId(hotelB);
        item.setDescription("Kaş Mavi Konak · Deluxe · 01.02.2027-03.02.2027, 2 gece, 1 oda");
        when(auth.check(any(), any(), any())).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_STAFF"), false, List.of(hotelA)));
        assertThatThrownBy(() -> service.redeem(user, org, payload))
                .isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.VoucherException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("WRONG_HOTEL");
                    assertThat(e.getHotelName()).isEqualTo("Kaş Mavi Konak");
                });
        assertThat(voucher.getStatus()).isNotEqualTo(VoucherStatus.REDEEMED);
        verify(payment, never()).release(any());
    }

    @Test
    void shortCode_typedLowerCaseWithDash_redeemsLikeTheQr_andTakesAShortTry() {
        var r = service.redeem(user, org, shortOf(voucher));
        assertThat(voucher.getStatus()).isEqualTo(VoucherStatus.REDEEMED);
        assertThat(r).isNotNull();
        verify(limiter).takeShortAttempt(org);
    }

    @Test
    void shortCode_alreadyUsed_answersLikeTheQr() {
        String code = shortOf(voucher);
        service.redeem(user, org, code);
        assertThatThrownBy(() -> service.redeem(user, org, code)).hasMessageContaining("ALREADY_REDEEMED");
    }

    @Test
    void shortCode_otherCompanyOrUnknown_isInvalid_notWrongSupplier() {
        String code = vouchers.shortCode(voucher.getId());
        when(voucherRepo.findByShortCodeInOrganization(any(), any())).thenReturn(List.of());
        assertThatThrownBy(() -> service.redeem(user, UUID.randomUUID(), code)).hasMessageContaining("INVALID");
        verify(voucherRepo, never()).findByIdForUpdate(any());
    }

    @Test
    void shortCode_twoHits_activeWins_twoActiveAreAmbiguous() {
        Voucher used = new Voucher();
        used.setId(UUID.randomUUID());
        used.setStatus(VoucherStatus.REDEEMED);
        String code = vouchers.shortCode(voucher.getId());
        when(voucherRepo.findByShortCodeInOrganization(eq(org), eq(vouchers.shortHash(code)))).thenReturn(List.of(used, voucher));
        service.redeem(user, org, code);
        assertThat(voucher.getStatus()).isEqualTo(VoucherStatus.REDEEMED);

        Voucher a = new Voucher(); a.setId(UUID.randomUUID()); a.setStatus(VoucherStatus.ACTIVE);
        Voucher b = new Voucher(); b.setId(UUID.randomUUID()); b.setStatus(VoucherStatus.ACTIVE);
        when(voucherRepo.findByShortCodeInOrganization(eq(org), eq(vouchers.shortHash(code)))).thenReturn(List.of(a, b));
        assertThatThrownBy(() -> service.redeem(user, org, code)).hasMessageContaining("AMBIGUOUS_CODE");
    }

    @Test
    void shortCode_isEightSignsOfTheAlphabet_andTheHashIsKeyed() {
        String code = vouchers.shortCode(voucher.getId());
        assertThat(code).hasSize(8).matches("[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}");
        assertThat(VoucherService.normalizeShort(" " + code.toLowerCase() + " ")).isEqualTo(code);
        assertThat(VoucherService.normalizeShort("ABCD-EFG0")).isNull();
        assertThat(vouchers.shortHash(code)).isNotEqualTo(VoucherService.hash(code));
        assertThat(new VoucherService(voucherRepo, itemRepo, SECRET + "x").shortHash(code)).isNotEqualTo(vouchers.shortHash(code));
    }

    // ---- BUS-BOARDING-CONTRACT 2: a BUS scan redeems as before and tells bus-service once per booking

    private UUID asBus() {
        item.setVertical(OrderItemVertical.BUS);
        item.setFulfillmentRef(UUID.randomUUID());
        return item.getFulfillmentRef();
    }

    @Test
    void busScan_releasesMoneyAsBefore_andReportsTheBookingsPassengers() {
        UUID booking = asBus();
        UUID trip = UUID.randomUUID();
        when(busBoarding.arrived(eq(booking), any())).thenReturn(new com.waylo.packagebookingservice.client.BusHoldClient.Envelope<>(true,
                new com.waylo.packagebookingservice.client.BusBoardingClient.ArrivedDto(booking, trip, 3, 0), null));
        var r = service.redeem(user, org, payload);
        verify(payment).release(item.getId());
        verify(busBoarding, times(1)).arrived(booking, new com.waylo.packagebookingservice.client.BusBoardingClient.ArrivedRequest(user));
        assertThat(r.amountReleased()).isEqualByComparingTo("90.00");
        assertThat(r.bus()).isEqualTo(new com.waylo.packagebookingservice.dto.RedeemResponse.BusBoarding(booking, trip, 3, 0, true));
        assertThat(voucher.getStatus()).isEqualTo(VoucherStatus.REDEEMED);
    }

    @Test
    void busScan_busServiceDown_redeemStands_recordedFalse() {
        UUID booking = asBus();
        when(busBoarding.arrived(any(), any())).thenThrow(new RuntimeException("Bus service returned HTTP 503"));
        var r = service.redeem(user, org, payload);
        assertThat(voucher.getStatus()).isEqualTo(VoucherStatus.REDEEMED);
        assertThat(r.bus().recorded()).isFalse();
        assertThat(r.bus().bookingId()).isEqualTo(booking);
    }

    @Test
    void busScan_alreadyUsedCode_staysAlreadyRedeemed_andBusIsNotAsked() {
        asBus();
        voucher.setStatus(VoucherStatus.REDEEMED);
        voucher.setRedeemedAt(Instant.now());
        assertThatThrownBy(() -> service.redeem(user, org, payload)).hasMessageContaining("ALREADY_REDEEMED");
        verify(busBoarding, never()).arrived(any(), any());
    }

    @Test
    void hotelScan_neverAsksBus() {
        var r = service.redeem(user, org, payload);
        assertThat(r.bus()).isNull();
        verify(busBoarding, never()).arrived(any(), any());
    }

    // ---- DECISIONS-3112 1.1: a CAR scan marks the pickup and keeps the money held

    private void asCar() {
        item.setVertical(OrderItemVertical.CAR);
        item.setFulfillmentRef(UUID.randomUUID());
    }

    @Test
    void carScan_marksPickup_noRelease_noLoyalty_andSaysSo() {
        asCar();
        var r = service.redeem(user, org, payload, 12345, 8);
        verify(carPickup).pickup(item.getFulfillmentRef(),
                new com.waylo.packagebookingservice.client.CarRentalPickupClient.PickupRequest(12345, 8));
        verify(payment, never()).release(any());
        verify(publisher, never()).publishOrderItemRedeemed(any());
        assertThat(r.amountReleased()).isNull();
        assertThat(r.notice()).isEqualTo("Araç teslim edildi. Ödemeniz, aracın dönüşü kaydedilince size aktarılır.");
        assertThat(r.rentalId()).isEqualTo(item.getFulfillmentRef());
        assertThat(item.getPickedUpAt()).isNotNull();
        assertThat(voucher.getStatus()).isEqualTo(VoucherStatus.REDEEMED);
    }

    @Test
    void carScan_refusedByCarRental_rollsTheVoucherBack() {
        asCar();
        when(carPickup.pickup(any(), any())).thenThrow(
                new com.waylo.packagebookingservice.exception.CarRejectedException(422, "DRIVER_LICENCE_PENDING", "no"));
        assertThatThrownBy(() -> service.redeem(user, org, payload))
                .isInstanceOf(com.waylo.packagebookingservice.exception.CarRejectedException.class);
        assertThat(voucher.getStatus()).isEqualTo(VoucherStatus.ACTIVE);
        verify(payment, never()).release(any());
    }

    @Test
    void hotelScan_stillReleasesAtTheScan() {
        var r = service.redeem(user, org, payload);
        verify(payment).release(item.getId());
        verifyNoInteractions(carPickup);
        assertThat(r.notice()).isNull();
    }

    private void assertCode(String code, HttpStatus status) {
        assertThatThrownBy(() -> service.redeem(user, org, payload)).isInstanceOfSatisfying(VoucherException.class, e -> {
            assertThat(e.getCode()).isEqualTo(code);
            assertThat(e.getStatus()).isEqualTo(status);
        });
    }

    @Test
    void happyPath_releasesOnce_andReturnsSupplierAmount() {
        var res = service.redeem(user, org, payload);
        assertThat(res.amountReleased()).isEqualByComparingTo("90.00");
        assertThat(res.description()).isEqualTo("Deluxe");
        assertThat(voucher.getStatus()).isEqualTo(VoucherStatus.REDEEMED);
        assertThat(voucher.getRedeemedByUserId()).isEqualTo(user);
        verify(payment, times(1)).release(item.getId());
        verify(auth).check(user, org, "RESERVATION_REDEEM");
    }

    @Test
    void redeem_queuesOrderItemRedeemedOutboxEvent_inRedeemTransaction() {
        UUID orderId = UUID.randomUUID(), customer = UUID.randomUUID();
        item.setOrderId(orderId);
        var order = new com.waylo.packagebookingservice.domain.Order();
        order.setId(orderId);
        order.setCustomerId(customer);
        when(orderRepo.findById(orderId)).thenReturn(Optional.of(order));
        service.redeem(user, org, payload);
        var cap = ArgumentCaptor.forClass(com.waylo.packagebookingservice.event.OrderItemRedeemedEvent.class);
        verify(publisher).publishOrderItemRedeemed(cap.capture());
        assertThat(cap.getValue().getCustomerId()).isEqualTo(customer);
        assertThat(cap.getValue().getOrderItemId()).isEqualTo(item.getId());
        assertThat(cap.getValue().getAmount()).isEqualByComparingTo("100.00");
        assertThat(cap.getValue().getEventType()).isEqualTo("ORDER_ITEM_REDEEMED");
    }

    @Test
    void secondRedeem_isAlreadyRedeemed409_withRedeemedAt_noSecondRelease() {
        service.redeem(user, org, payload);
        assertThatThrownBy(() -> service.redeem(user, org, payload)).isInstanceOfSatisfying(VoucherException.class, e -> {
            assertThat(e.getCode()).isEqualTo("ALREADY_REDEEMED");
            assertThat(e.getStatus().value()).isEqualTo(409);
            assertThat(e.getRedeemedAt()).isEqualTo(voucher.getRedeemedAt());
        });
        verify(payment, times(1)).release(any());
    }

    @Test
    void concurrentDoubleRedeem_exactlyOneSucceeds() throws Exception {
        int n = 8;
        ExecutorService pool = Executors.newFixedThreadPool(n);
        CountDownLatch go = new CountDownLatch(1);
        List<Future<Boolean>> futures = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            futures.add(pool.submit(() -> {
                go.await();
                try {
                    service.redeem(user, org, payload);
                    return true;
                } catch (VoucherException e) {
                    assertThat(e.getCode()).isEqualTo("ALREADY_REDEEMED");
                    return false;
                }
            }));
        }
        go.countDown();
        int ok = 0;
        for (Future<Boolean> f : futures) if (f.get(10, TimeUnit.SECONDS)) ok++;
        pool.shutdown();
        assertThat(ok).isEqualTo(1);
        verify(payment, times(1)).release(item.getId());
    }

    @Test
    void wrongOrg_wrongSupplier_noRelease_andCountsAsFailure() {
        UUID other = UUID.randomUUID();
        assertThatThrownBy(() -> service.redeem(user, other, payload)).isInstanceOfSatisfying(VoucherException.class,
                e -> assertThat(e.getCode()).isEqualTo("WRONG_SUPPLIER"));
        verify(payment, never()).release(any());
        verify(limiter).recordFailure(other);
        assertThat(voucher.getStatus()).isEqualTo(VoucherStatus.ACTIVE);
    }

    @Test
    void alreadyRedeemed_byOtherOrg_doesNotRevealRedeemedAt() {
        voucher.setStatus(VoucherStatus.REDEEMED);
        voucher.setRedeemedAt(Instant.now());
        UUID other = UUID.randomUUID();
        assertThatThrownBy(() -> service.redeem(user, other, payload)).isInstanceOfSatisfying(VoucherException.class, e -> {
            assertThat(e.getCode()).isEqualTo("WRONG_SUPPLIER");
            assertThat(e.getRedeemedAt()).isNull();
        });
    }

    @Test
    void expired() {
        voucher.setValidUntil(Instant.now().minusSeconds(5));
        assertCode("EXPIRED", HttpStatus.UNPROCESSABLE_ENTITY);
        verify(payment, never()).release(any());
    }

    @Test
    void notYetValid() {
        voucher.setValidFrom(Instant.now().plusSeconds(3600));
        voucher.setValidUntil(Instant.now().plusSeconds(7200));
        assertCode("NOT_YET_VALID", HttpStatus.UNPROCESSABLE_ENTITY);
        assertThatThrownBy(() -> service.redeem(user, org, payload)).isInstanceOfSatisfying(VoucherException.class, e -> {
            assertThat(e.getValidFrom()).isEqualTo(voucher.getValidFrom());
            assertThat(e.getValidUntil()).isEqualTo(voucher.getValidUntil());
        });
    }

    @Test
    void voidVoucher() {
        voucher.setStatus(VoucherStatus.VOID);
        assertCode("VOID", HttpStatus.UNPROCESSABLE_ENTITY);
        verify(payment, never()).release(any());
    }

    @Test
    void releaseFailure_rollsBackToActive_andPropagates503() {
        when(payment.release(item.getId())).thenThrow(new PaymentUnavailableException("down"));
        assertThatThrownBy(() -> service.redeem(user, org, payload)).isInstanceOf(PaymentUnavailableException.class);
        assertThat(voucher.getStatus()).isEqualTo(VoucherStatus.ACTIVE);
        assertThat(voucher.getRedeemedAt()).isNull();
        verify(limiter, never()).recordFailure(any());
        // retry works after payment recovers
        doReturn(new PaymentEscrowClient.Envelope<>(true,
                new PaymentEscrowClient.EscrowDto(item.getId(), new BigDecimal("90.00"), "USD", "RELEASED"), null))
                .when(payment).release(item.getId());
        assertThat(service.redeem(user, org, payload).voucherId()).isEqualTo(voucher.getId());
    }

    @Test
    void invalidPayloads_andWrongCode() {
        for (String bad : new String[] {"garbage", "WAYLO2:" + voucher.getId() + ":AAAAAAAAAAAAAAAAAAAAAA",
                "WAYLO1:" + voucher.getId() + ":AAAAAAAAAAAAAAAAAAAAAA", // right shape, wrong code
                "WAYLO1:" + UUID.randomUUID() + ":AAAAAAAAAAAAAAAAAAAAAA", ""}) {
            assertThatThrownBy(() -> service.redeem(user, org, bad)).isInstanceOfSatisfying(VoucherException.class,
                    e -> assertThat(e.getCode()).isEqualTo("INVALID_VOUCHER"));
        }
        verify(payment, never()).release(any());
    }

    @Test
    void noRedeemPermission_forbidden_beforeAnyVoucherLookup() {
        when(auth.check(user, org, "RESERVATION_REDEEM")).thenReturn(new AuthAccessClient.AccessDecision(false, List.of()));
        assertThatThrownBy(() -> service.redeem(user, org, payload)).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(voucherRepo, payment);
        verify(limiter, never()).recordFailure(any());
    }

    @Test
    void attemptLimit_blocksWith429_beforeLookup() {
        when(limiter.isBlocked(org)).thenReturn(true);
        assertCode("TOO_MANY_ATTEMPTS", HttpStatus.TOO_MANY_REQUESTS);
        verifyNoInteractions(voucherRepo, payment);
    }
}
