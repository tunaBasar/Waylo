package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.CarHoldClient;
import com.waylo.packagebookingservice.client.FlightHoldClient;
import com.waylo.packagebookingservice.client.HotelHoldClient;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.client.PricingClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.dto.PackageOrderCreateRequest;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.exception.CarRejectedException;
import com.waylo.packagebookingservice.exception.HotelRejectedException;
import com.waylo.packagebookingservice.exception.PackageItemFailedException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** PACKAGE-ORDER-CONTRACT.md: multi-item order create, compensation, confirm failure, promo, cancellation preview. */
@ExtendWith(MockitoExtension.class)
class PackageOrderTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final UUID SELLER = UUID.randomUUID();

    @Mock OrderRepository orderRepository;
    @Mock OrderItemRepository orderItemRepository;
    @Mock OrderEventPublisher eventPublisher;
    @Mock HotelHoldClient hotelHoldClient;
    @Mock CarHoldClient carHoldClient;
    @Mock com.waylo.packagebookingservice.client.BusHoldClient busHoldClient;
    @Mock FlightHoldClient flightHoldClient;
    @Mock PaymentEscrowClient paymentEscrowClient;
    @Mock VoucherService voucherService;
    @Mock PricingClient pricingClient;

    private OrderServiceImpl service;
    private final UUID customer = UUID.randomUUID();
    private final Instant hotelExpiry = Instant.now().plusSeconds(900);
    private final Instant carExpiry = Instant.now().plusSeconds(600);

    @BeforeEach
    void setUp() {
        service = new OrderServiceImpl(orderRepository, orderItemRepository, eventPublisher, hotelHoldClient, carHoldClient,
                busHoldClient, flightHoldClient, SELLER.toString(), paymentEscrowClient, voucherService,
                new PricingApplier(pricingClient), new CancellationPolicyResolver("", "", "", "", "", ""), org.mockito.Mockito.mock(com.waylo.packagebookingservice.repository.OrderSplitRepository.class), org.mockito.Mockito.mock(com.waylo.packagebookingservice.repository.OrderSplitShareRepository.class), org.mockito.Mockito.mock(com.waylo.packagebookingservice.client.CrmClient.class), org.mockito.Mockito.mock(com.waylo.packagebookingservice.client.CheckinClient.class));
    }

    private HotelHoldClient.HoldDto hotelHold(UUID id) {
        return hotelHold(id, hotelExpiry);
    }

    private HotelHoldClient.HoldDto hotelHold(UUID id, Instant expiry) {
        return new HotelHoldClient.HoldDto(id, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
                UUID.randomUUID(), LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 3), 2, 1, "HELD", "TRY",
                new BigDecimal("1000.00"), expiry, "FREE_CANCELLATION", null, null, null, 2, java.util.List.of(5));
    }

    private CarHoldClient.HoldDto carHold(UUID id) {
        return new CarHoldClient.HoldDto(id, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), "ECONOMY", "AUTOMATIC", "Fiat Egea",
                LocalDateTime.of(2026, 12, 1, 10, 0), LocalDateTime.of(2026, 12, 3, 10, 0), 2, "TRY", new BigDecimal("600.00"),
                BigDecimal.ZERO, 300, "HELD", carExpiry);
    }

    private PackageOrderCreateRequest.Item hotelItem() {
        return new PackageOrderCreateRequest.Item(OrderItemVertical.HOTEL, UUID.randomUUID(), null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null, null);
    }

    private PackageOrderCreateRequest.Item carItem() {
        return new PackageOrderCreateRequest.Item(OrderItemVertical.CAR, null, UUID.randomUUID(), UUID.randomUUID(), "ECONOMY",
                "AUTOMATIC", LocalDateTime.of(2026, 12, 1, 10, 0), LocalDateTime.of(2026, 12, 3, 10, 0), 30,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null);
    }

    private void stubSaves() {
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.saveAndFlush(any(OrderItem.class))).thenAnswer(inv -> {
            OrderItem i = inv.getArgument(0);
            if (i.getId() == null) i.setId(UUID.randomUUID());
            return i;
        });
    }

    @Test
    void allSucceed_oneOrderTwoItemsTotalAndMinTtl() {
        UUID h = UUID.randomUUID(), c = UUID.randomUUID();
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hotelHold(h), null));
        when(carHoldClient.hold(any())).thenReturn(new CarHoldClient.Envelope<>(true, carHold(c), null));
        stubSaves();

        var r = service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(hotelItem(), carItem()), null, null));

        assertThat(r.items()).hasSize(2);
        assertThat(r.totalAmount()).isEqualByComparingTo("1600.00");
        assertThat(r.holdExpiresAt()).isAfter(carExpiry); // every hold is extended to the 15 minute payment window
        assertThat(r.holdExpiresAt()).isBefore(Instant.now().plusSeconds(16 * 60));
        verify(hotelHoldClient).extend(eq(h), any());
        verify(carHoldClient).extend(eq(c), any());
        assertThat(r.items()).extracting(i -> i.vertical()).containsExactly(OrderItemVertical.HOTEL, OrderItemVertical.CAR);
        assertThat(r.items()).extracting(i -> i.fulfillmentRef()).containsExactly(h, c);
        verify(hotelHoldClient, never()).release(any());
        verify(carHoldClient, never()).release(any());
        verify(eventPublisher).publishOrderCreated(any());
    }

    @Test
    void cartCheckout_setsHotelIdAndBranchesOnItems() {
        UUID h = UUID.randomUUID(), c = UUID.randomUUID();
        var hh = hotelHold(h);
        var ch = carHold(c);
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hh, null));
        when(carHoldClient.hold(any())).thenReturn(new CarHoldClient.Envelope<>(true, ch, null));
        stubSaves();

        var r = service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(hotelItem(), carItem()), null, null));

        assertThat(r.items().get(0).hotelId()).isEqualTo(hh.hotelId());
        assertThat(r.items().get(0).pickupBranchId()).isNull();
        assertThat(r.items().get(1).hotelId()).isNull();
        assertThat(r.items().get(1).pickupBranchId()).isEqualTo(ch.pickupBranchId());
        assertThat(r.items().get(1).returnBranchId()).isEqualTo(ch.returnBranchId());
    }

    @Test
    void shortHotelHold_isExtendedToTheFullWindow_orderGetsTheNewExpiry() {
        UUID h = UUID.randomUUID();
        Instant shortExpiry = Instant.now().plusSeconds(180); // the 30.11 case: hotel hold capped at the old cart quote
        var shortHold = hotelHold(h, shortExpiry);
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, shortHold, null));
        stubSaves();

        var r = service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(hotelItem()), null, null));

        verify(hotelHoldClient).extend(eq(h), any());
        assertThat(r.holdExpiresAt()).isAfter(Instant.now().plusSeconds(14 * 60));
    }

    @Test
    void holdThatIsGone_failsCheckoutWith409CartItemExpired_andReleasesTheOthers() {
        UUID h = UUID.randomUUID(), c = UUID.randomUUID();
        Instant shortExpiry = Instant.now().plusSeconds(60);
        var shortCar = new CarHoldClient.HoldDto(c, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), "ECONOMY", "AUTOMATIC", "Fiat Egea",
                LocalDateTime.of(2026, 12, 1, 10, 0), LocalDateTime.of(2026, 12, 3, 10, 0), 2, "TRY", new BigDecimal("600.00"),
                BigDecimal.ZERO, 300, "HELD", shortExpiry);
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hotelHold(h), null));
        when(carHoldClient.hold(any())).thenReturn(new CarHoldClient.Envelope<>(true, shortCar, null));
        org.mockito.Mockito.doThrow(decoded(new com.waylo.packagebookingservice.client.CarHoldFeignConfig().carHoldErrorDecoder(), 409,
                "{\"error\":\"HOLD_EXPIRED\",\"message\":\"gone\"}")).when(carHoldClient).extend(eq(c), any());

        assertThatThrownBy(() -> service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(hotelItem(), carItem()), null, null)))
                .isInstanceOfSatisfying(PackageItemFailedException.class, e -> {
                    assertThat(e.getItemIndex()).isEqualTo(1);
                    assertThat(e.getCause()).isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.SplitException.class, s -> {
                        assertThat(s.getStatus()).isEqualTo(409);
                        assertThat(s.getCode()).isEqualTo("CART_ITEM_EXPIRED");
                    });
                });
        verify(hotelHoldClient).release(h);
        verifyNoInteractions(orderRepository);
    }

    @Test
    void secondHoldFails_firstReleased_noOrder_indexReported() {
        UUID h = UUID.randomUUID();
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hotelHold(h), null));
        when(carHoldClient.hold(any())).thenThrow(new CarRejectedException(409, "VEHICLE_UNAVAILABLE", "none"));

        assertThatThrownBy(() -> service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(hotelItem(), carItem()), null, null)))
                .isInstanceOfSatisfying(PackageItemFailedException.class, e -> {
                    assertThat(e.getItemIndex()).isEqualTo(1);
                    assertThat(e.getCause()).isInstanceOf(CarRejectedException.class);
                });
        verify(hotelHoldClient).release(h);
        verifyNoInteractions(orderRepository);
    }

    private OrderItem confirmable(UUID orderId, OrderItemVertical v, UUID hold, String net) {
        OrderItem i = new OrderItem();
        i.setId(UUID.randomUUID());
        i.setOrderId(orderId);
        i.setVertical(v);
        i.setFulfillmentRef(hold);
        i.setUnitAmount(new BigDecimal(net));
        i.setNetAmount(new BigDecimal(net));
        i.setQuantity(1);
        i.setCurrency("TRY");
        return i;
    }

    private Order order(UUID id, OrderStatus s) {
        Order o = new Order();
        o.setId(id);
        o.setCustomerId(customer);
        o.setCurrency("TRY");
        o.setStatus(s);
        o.setTotalAmount(new BigDecimal("1600.00"));
        return o;
    }

    @Test
    void markPaid_setsPaidAtOnce() {
        UUID orderId = UUID.randomUUID();
        OrderItem hotel = confirmable(orderId, OrderItemVertical.HOTEL, UUID.randomUUID(), "1000.00");
        Order pending = order(orderId, OrderStatus.PENDING);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(pending));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(hotel));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        Instant before = Instant.now();

        service.markPaid(orderId);

        assertThat(pending.getStatus()).isEqualTo(OrderStatus.CONFIRMED);
        assertThat(pending.getPaidAt()).isNotNull().isAfterOrEqualTo(before);
        Instant first = pending.getPaidAt();
        service.markPaid(orderId); // already CONFIRMED: idempotent path keeps the first payment time
        assertThat(pending.getPaidAt()).isEqualTo(first);
    }

    @Test
    void confirmFailsAfterPayment_thatItemRefunded_restKept() {
        UUID orderId = UUID.randomUUID();
        OrderItem hotel = confirmable(orderId, OrderItemVertical.HOTEL, UUID.randomUUID(), "1000.00");
        OrderItem car = confirmable(orderId, OrderItemVertical.CAR, UUID.randomUUID(), "600.00");
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order(orderId, OrderStatus.PENDING)));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(hotel, car));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(carHoldClient.confirm(car.getFulfillmentRef())).thenThrow(new CarRejectedException(422, "HOLD_EXPIRED", "x"));

        var r = service.markPaid(orderId);

        assertThat(r.status()).isEqualTo("CONFIRMED");
        assertThat(r.refundItemIds()).containsExactly(car.getId());
        assertThat(car.getCancelOutcome()).isEqualTo("REFUND");
        assertThat(car.getRefundAmount()).isEqualByComparingTo("600.00");
        assertThat(hotel.getCancelOutcome()).isNull();
        verify(hotelHoldClient).confirm(hotel.getFulfillmentRef());
        verify(carHoldClient).release(car.getFulfillmentRef());
        verify(voucherService).createForItems(List.of(hotel)); // no voucher for the refunded item
    }

    @Test
    void allConfirmsFail_wholePaymentRolledBack() {
        UUID orderId = UUID.randomUUID();
        OrderItem hotel = confirmable(orderId, OrderItemVertical.HOTEL, UUID.randomUUID(), "1000.00");
        OrderItem car = confirmable(orderId, OrderItemVertical.CAR, UUID.randomUUID(), "600.00");
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order(orderId, OrderStatus.PENDING)));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(hotel, car));
        when(hotelHoldClient.confirm(any())).thenThrow(new HotelRejectedException(422, "HOLD_EXPIRED", "x"));
        when(carHoldClient.confirm(any())).thenThrow(new CarRejectedException(422, "HOLD_EXPIRED", "x"));

        assertThatThrownBy(() -> service.markPaid(orderId)).isInstanceOf(HotelRejectedException.class);
        verify(orderRepository, never()).saveAndFlush(any());
    }

    @Test
    void promo_appliesOncePerOrder_onFirstItemThatAcceptsIt() throws Exception {
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hotelHold(UUID.randomUUID()), null));
        when(carHoldClient.hold(any())).thenReturn(new CarHoldClient.Envelope<>(true, carHold(UUID.randomUUID()), null));
        // hotel: promo belongs to another vertical -> invalid there; car: accepted with 60 off
        when(pricingClient.quote(argThat(q -> q != null && "OTEL".equals(q.vertical()) && q.promoCode() != null)))
                .thenThrow(new com.waylo.packagebookingservice.exception.BusinessRuleException("PROMO_CODE_INVALID", "wrong vertical"));
        when(pricingClient.quote(argThat(q -> q != null && "OTEL".equals(q.vertical()) && q.promoCode() == null)))
                .thenReturn(JSON.readTree("{\"netAmount\":1000.00,\"discountLines\":[]}"));
        when(pricingClient.quote(argThat(q -> q != null && "ARAÇ".equals(q.vertical()))))
                .thenReturn(JSON.readTree("{\"netAmount\":540.00,\"discountLines\":[{\"amount\":60.00,\"fundedBy\":\"PLATFORM\"}]}"));
        stubSaves();

        var r = service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(hotelItem(), carItem()), "SUMMER", null));

        assertThat(r.totalAmount()).isEqualByComparingTo("1540.00");
        assertThat(r.items().get(0).discountAmount()).isEqualByComparingTo("0");
        assertThat(r.items().get(1).discountAmount()).isEqualByComparingTo("60.00");
        assertThat(r.items().get(1).grossAmount()).isEqualByComparingTo("600.00"); // commission base stays gross
        assertThat(r.items().get(1).promoCode()).isEqualTo("SUMMER");
    }

    private PackageOrderCreateRequest.Item flightItem(String type, String number, String nationality) {
        return new PackageOrderCreateRequest.Item(OrderItemVertical.FLIGHT, null, null, null, null, null, null, null, null,
                "offer", "12A", "Ali", "Yilmaz", type, number, nationality, null, null, null, null, null, null, null);
    }

    @Test
    void flightItemWithInvalidIdentity_rejectedBeforeAnyHold() {
        assertThatThrownBy(() -> service.createPackageOrder(customer,
                new PackageOrderCreateRequest(List.of(hotelItem(), flightItem("PASSPORT", "AB12345", "TR")), null, null)))
                .isInstanceOfSatisfying(PackageItemFailedException.class, e -> {
                    assertThat(e.getCause()).isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.InvalidIdentityException.class,
                            c -> assertThat(c.getCode()).isEqualTo("INVALID_IDENTITY"));
                    assertThat(e.getCause().getMessage()).startsWith("Item 2").doesNotContain("AB12345");
                });
        verifyNoInteractions(hotelHoldClient, flightHoldClient);
    }

    // ---- several passengers per FLIGHT item (FLIGHT-SUPPLIER-CONTRACT.md section 10.2) ----

    private static com.waylo.packagebookingservice.dto.FlightPassenger passenger(String first, String number, String seat) {
        return new com.waylo.packagebookingservice.dto.FlightPassenger(first, "Yilmaz", "PASSPORT", number, "DE", seat);
    }

    private PackageOrderCreateRequest.Item groupItem(String offerId, com.waylo.packagebookingservice.dto.FlightPassenger... ps) {
        return new PackageOrderCreateRequest.Item(OrderItemVertical.FLIGHT, null, null, null, null, null, null, null, null,
                offerId, null, null, null, null, null, null, null, null, null, null, null, null, List.of(ps));
    }

    private FlightHoldClient.Envelope<FlightHoldClient.HoldDto> flightHold(FlightHoldClient.HoldRequest r) {
        return new FlightHoldClient.Envelope<>(true, new FlightHoldClient.HoldDto(UUID.randomUUID(), "INTERNAL", "TK100", "THY",
                "IST", "ESB", Instant.parse("2026-12-01T10:00:00Z"), Instant.parse("2026-12-01T11:00:00Z"), "ECONOMY",
                r.seatNumber() == null ? "1A" : r.seatNumber(), r.passengerFirstName(), r.passengerLastName(), "TRY",
                new BigDecimal("150.00"), BigDecimal.ZERO, "HELD", hotelExpiry, null, null, r.identityType(),
                r.identityNumber(), r.nationality()), null);
    }

    private PackageItemFailedException failure(PackageOrderCreateRequest.Item... items) {
        Throwable t = org.assertj.core.api.Assertions.catchThrowable(() ->
                service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(items), null, null)));
        assertThat(t).isInstanceOf(PackageItemFailedException.class);
        return (PackageItemFailedException) t;
    }

    private static String code(PackageItemFailedException e) {
        return ((com.waylo.packagebookingservice.exception.InvalidIdentityException) e.getCause()).getCode();
    }

    @Test
    void threePassengers_threeHoldsWithDistinctKeys_threeOrderItemsInListOrder() {
        when(flightHoldClient.hold(any())).thenAnswer(inv -> flightHold(inv.getArgument(0)));
        stubSaves();

        var r = service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(groupItem("offer",
                passenger("Ali", "AB11111", "3A"), passenger("Ayse", "AB22222", null), passenger("Can", "AB33333", "3c"))), null, null));

        var captor = org.mockito.ArgumentCaptor.forClass(FlightHoldClient.HoldRequest.class);
        verify(flightHoldClient, times(3)).hold(captor.capture());
        var reqs = captor.getAllValues();
        assertThat(reqs).extracting(FlightHoldClient.HoldRequest::passengerFirstName).containsExactly("Ali", "Ayse", "Can");
        assertThat(reqs).extracting(FlightHoldClient.HoldRequest::seatNumber).containsExactly("3A", null, "3C");
        assertThat(reqs).extracting(FlightHoldClient.HoldRequest::offerId).containsOnly("offer");
        assertThat(reqs).extracting(FlightHoldClient.HoldRequest::idempotencyKey).doesNotHaveDuplicates().allMatch(k -> k.startsWith("pk-"));
        assertThat(r.items()).hasSize(3);
        assertThat(r.items()).extracting(i -> i.vertical()).containsOnly(OrderItemVertical.FLIGHT);
        assertThat(r.items()).extracting(i -> i.flight().arrivalAt()).containsOnly(Instant.parse("2026-12-01T11:00:00Z"));
        assertThat(r.totalAmount()).isEqualByComparingTo("450.00");
        verify(flightHoldClient, never()).release(any());
    }

    @Test
    void holdOfPassengerTwoFails_firstReleased_cartIndexReported() {
        UUID h = UUID.randomUUID();
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hotelHold(h), null));
        List<UUID> taken = new ArrayList<>();
        when(flightHoldClient.hold(any())).thenAnswer(inv -> {
            FlightHoldClient.HoldRequest req = inv.getArgument(0);
            if ("Ayse".equals(req.passengerFirstName())) {
                throw new com.waylo.packagebookingservice.exception.FlightRejectedException(409, "NO_SEAT_AVAILABLE", "none");
            }
            var env = flightHold(req);
            taken.add(env.data().holdId());
            return env;
        });

        PackageItemFailedException e = failure(hotelItem(), groupItem("offer",
                passenger("Ali", "AB11111", null), passenger("Ayse", "AB22222", null), passenger("Can", "AB33333", null)));

        assertThat(e.getItemIndex()).isEqualTo(1);
        assertThat(e.getPart()).isEqualTo("passenger 2");
        assertThat(e.getMessage()).contains("passenger 2");
        assertThat(taken).hasSize(1);
        verify(flightHoldClient).release(taken.get(0));
        verify(hotelHoldClient).release(h);
        verify(flightHoldClient, times(2)).hold(any()); // passenger 3 never held
        verifyNoInteractions(orderRepository);
    }

    @Test
    void duplicateIdentityInOneItem_rejectedBeforeAnyHold() {
        PackageItemFailedException e = failure(hotelItem(), groupItem("offer",
                passenger("Ali", "AB11111", null), passenger("Ayse", "ab11111", null)));
        assertThat(e.getItemIndex()).isEqualTo(1);
        assertThat(code(e)).isEqualTo("DUPLICATE_IDENTITY");
        assertThat(e.getCause().getMessage()).contains("passenger 2").doesNotContain("AB11111");
        verifyNoInteractions(hotelHoldClient, flightHoldClient);
    }

    @Test
    void duplicateIdentityOnTwoItemsWithTheSameOffer_rejected() {
        PackageItemFailedException e = failure(groupItem("offer", passenger("Ali", "AB11111", null)),
                groupItem("offer", passenger("Veli", "AB11111", null)));
        assertThat(e.getItemIndex()).isEqualTo(1);
        assertThat(code(e)).isEqualTo("DUPLICATE_IDENTITY");
        verifyNoInteractions(flightHoldClient);
    }

    @Test
    void sameIdentityOnDifferentOffers_allowed() {
        when(flightHoldClient.hold(any())).thenAnswer(inv -> flightHold(inv.getArgument(0)));
        stubSaves();
        var r = service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(
                groupItem("outbound", passenger("Ali", "AB11111", null)),
                groupItem("return", passenger("Ali", "AB11111", null))), null, null));
        assertThat(r.items()).hasSize(2);
    }

    @Test
    void duplicateSeatInOneItem_rejected() {
        PackageItemFailedException e = failure(groupItem("offer",
                passenger("Ali", "AB11111", "3A"), passenger("Ayse", "AB22222", " 3a ")));
        assertThat(e.getItemIndex()).isEqualTo(0);
        assertThat(code(e)).isEqualTo("DUPLICATE_SEAT");
        verifyNoInteractions(flightHoldClient);
    }

    @Test
    void bothPassengerForms_badRequest() {
        var both = new PackageOrderCreateRequest.Item(OrderItemVertical.FLIGHT, null, null, null, null, null, null, null, null,
                "offer", null, "Ali", null, null, null, null, null, null, null, null, null, null,
                List.of(passenger("Ali", "AB11111", null)));
        PackageItemFailedException e = failure(hotelItem(), both);
        assertThat(e.getItemIndex()).isEqualTo(1);
        assertThat(e.getCause()).isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Use either flightPassengers or the single passenger fields");
        verifyNoInteractions(hotelHoldClient, flightHoldClient);
    }

    @Test
    void flatFlightItem_unchanged_oneHoldWithTheItemKey() {
        when(flightHoldClient.hold(any())).thenAnswer(inv -> flightHold(inv.getArgument(0)));
        stubSaves();

        var r = service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(flightItem("PASSPORT", "AB12345", "DE")), null, null));

        var captor = org.mockito.ArgumentCaptor.forClass(FlightHoldClient.HoldRequest.class);
        verify(flightHoldClient).hold(captor.capture());
        var req = captor.getValue();
        assertThat(req.seatNumber()).isEqualTo("12A");
        assertThat(req.passengerFirstName()).isEqualTo("Ali");
        assertThat(req.identityNumber()).isEqualTo("AB12345");
        String expectedKey = "pk-" + UUID.nameUUIDFromBytes((req.orderCorrelationId() + ":0")
                .getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertThat(req.idempotencyKey()).isEqualTo(expectedKey);
        assertThat(r.items()).hasSize(1);
    }

    @Test
    void promoInvalidForEveryItem_failsAndReleasesHolds() {
        UUID h = UUID.randomUUID();
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hotelHold(h), null));
        when(pricingClient.quote(any())).thenThrow(new com.waylo.packagebookingservice.exception.BusinessRuleException("PROMO_CODE_INVALID", "no"));

        assertThatThrownBy(() -> service.createPackageOrder(customer,
                new PackageOrderCreateRequest(List.of(hotelItem()), "NOPE", null)))
                .isInstanceOfSatisfying(PackageItemFailedException.class,
                        e -> assertThat(e.getCause()).hasMessage("no"));
        verify(hotelHoldClient).release(h);
    }

    @Test
    void cancellationPreview_listsEveryItemAndSumsRefunds() {
        UUID orderId = UUID.randomUUID();
        OrderItem hotel = confirmable(orderId, OrderItemVertical.HOTEL, UUID.randomUUID(), "1000.00");
        OrderItem car = confirmable(orderId, OrderItemVertical.CAR, UUID.randomUUID(), "600.00");
        hotel.setDescription("hotel");
        car.setDescription("car");
        hotel.setCancellationPolicy("FREE_CANCELLATION");
        car.setCancellationPolicy("NON_REFUNDABLE");
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order(orderId, OrderStatus.CONFIRMED)));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(hotel, car));
        when(paymentEscrowClient.preview(eq(hotel.getId()), any())).thenReturn(env(cancel(hotel.getId(), "REFUND", "1000.00")));
        when(paymentEscrowClient.preview(eq(car.getId()), any())).thenReturn(env(cancel(car.getId(), "NO_REFUND", "0.00")));

        var p = service.cancellationPreview(customer, orderId);

        assertThat(p.cancellable()).isTrue();
        assertThat(p.items()).hasSize(2);
        assertThat(p.items().get(0).outcome()).isEqualTo("REFUND");
        assertThat(p.items().get(1).outcome()).isEqualTo("NO_REFUND");
        assertThat(p.totalRefund()).isEqualByComparingTo("1000.00");
    }

    @Test
    void adminPaymentState() {
        OrderItem a = confirmable(UUID.randomUUID(), OrderItemVertical.CAR, null, "10.00");
        OrderItem b = confirmable(UUID.randomUUID(), OrderItemVertical.HOTEL, null, "10.00");
        assertThat(AdminOrderService.paymentState(OrderStatus.PENDING, List.of(a, b))).isEqualTo("UNPAID");
        assertThat(AdminOrderService.paymentState(OrderStatus.CONFIRMED, List.of(a, b))).isEqualTo("PAID");
        a.setCancelOutcome("REFUND");
        assertThat(AdminOrderService.paymentState(OrderStatus.CONFIRMED, List.of(a, b))).isEqualTo("PARTIALLY_REFUNDED");
        b.setCancelOutcome("REFUND");
        assertThat(AdminOrderService.paymentState(OrderStatus.CANCELLED, new ArrayList<>(List.of(a, b)))).isEqualTo("REFUNDED");
    }

    private static PaymentEscrowClient.CancellationDto cancel(UUID id, String outcome, String refund) {
        return new PaymentEscrowClient.CancellationDto(id, outcome, true, null, new BigDecimal("1.00"), new BigDecimal(refund),
                BigDecimal.ZERO, BigDecimal.ZERO, "TRY", "HELD");
    }

    private static PaymentEscrowClient.Envelope<PaymentEscrowClient.CancellationDto> env(PaymentEscrowClient.CancellationDto d) {
        return new PaymentEscrowClient.Envelope<>(true, d, null);
    }

    // PERSONA-FIXES-CONTRACT 7.1: a DUFFEL hold follows the airline's deadline, the router refuses every extend (409)

    private PackageOrderCreateRequest.Item duffelItem() {
        return new PackageOrderCreateRequest.Item(OrderItemVertical.FLIGHT, null, null, null, null, null, null, null, null,
                "DFL.off_0000Test", null, "Ali", "Yilmaz", null, null, null, null, null, null, null, null, null, null);
    }

    private FlightHoldClient.Envelope<FlightHoldClient.HoldDto> duffelHold(UUID id, Instant expiry) {
        return new FlightHoldClient.Envelope<>(true, new FlightHoldClient.HoldDto(id, "DUFFEL", "ZZ1421", "Duffel Airways",
                "IST", "AYT", Instant.parse("2027-01-05T10:00:00Z"), Instant.parse("2027-01-05T11:20:00Z"), "ECONOMY",
                null, "Ali", "Yilmaz", "TRY", new BigDecimal("1699.00"), new BigDecimal("1699.00"), "HELD", expiry, null, null,
                null, null, null, "EUR", new BigDecimal("45.00"), new BigDecimal("37.7556"), false, null, null, true), null);
    }

    /** The exception the hold client's own decoder makes from a response (PERSONA-FIXES-CONTRACT 7.1: never a hand-made FeignException). */
    static RuntimeException decoded(feign.codec.ErrorDecoder decoder, int status, String body) {
        feign.Request request = feign.Request.create(feign.Request.HttpMethod.POST, "http://svc/internal/holds/x/extend",
                java.util.Map.of(), null, java.nio.charset.StandardCharsets.UTF_8, null);
        feign.Response response = feign.Response.builder().status(status).reason("x").request(request).headers(java.util.Map.of())
                .body(body, java.nio.charset.StandardCharsets.UTF_8).build();
        return (RuntimeException) decoder.decode("HoldClient#extend", response);
    }

    private void duffelExtendAnswers409() {
        // the router's answer for a DUFFEL hold (FlightSupplierRouter.extend), through the flight client's decoder
        org.mockito.Mockito.lenient().doThrow(decoded(new com.waylo.packagebookingservice.client.FlightHoldFeignConfig().flightHoldErrorDecoder(), 409,
                "{\"error\":\"HOLD_NOT_EXTENDABLE\",\"message\":\"A Duffel hold follows the airline's deadline\"}")).when(flightHoldClient).extend(any(), any());
    }

    private PackageItemFailedException failureOf(PackageOrderCreateRequest.Item... items) {
        Throwable t = org.assertj.core.api.Assertions.catchThrowable(() ->
                service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(items), null, null)));
        assertThat(t).isInstanceOf(PackageItemFailedException.class);
        return (PackageItemFailedException) t;
    }

    private static void assertExpired(PackageItemFailedException e, int index) {
        assertThat(e.getItemIndex()).isEqualTo(index);
        assertThat(e.getCause()).isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.SplitException.class, s -> {
            assertThat(s.getStatus()).isEqualTo(409);
            assertThat(s.getCode()).isEqualTo("CART_ITEM_EXPIRED");
        });
    }

    @Test
    void expiredHotelHold_409ThroughTheHotelDecoder_isCartItemExpiredWithItsIndex() {
        UUID h = UUID.randomUUID();
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hotelHold(h, Instant.now().plusSeconds(120)), null));
        org.mockito.Mockito.doThrow(decoded(new com.waylo.packagebookingservice.client.HotelHoldFeignConfig().hotelHoldErrorDecoder(), 409,
                "{\"error\":\"HOLD_EXPIRED\",\"message\":\"expired\"}")).when(hotelHoldClient).extend(eq(h), any());

        assertExpired(failureOf(hotelItem()), 0);
        verify(hotelHoldClient).release(h);
    }

    @Test
    void goneCarHold_404ThroughTheCarDecoder_isCartItemExpired_andACarOutageStays503() {
        UUID h = UUID.randomUUID(), c = UUID.randomUUID();
        var shortCar = new CarHoldClient.HoldDto(c, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), "ECONOMY", "AUTOMATIC", "Fiat Egea",
                LocalDateTime.of(2026, 12, 1, 10, 0), LocalDateTime.of(2026, 12, 3, 10, 0), 2, "TRY", new BigDecimal("600.00"),
                BigDecimal.ZERO, 300, "HELD", Instant.now().plusSeconds(60));
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hotelHold(h), null));
        when(carHoldClient.hold(any())).thenReturn(new CarHoldClient.Envelope<>(true, shortCar, null));
        var carDecoder = new com.waylo.packagebookingservice.client.CarHoldFeignConfig().carHoldErrorDecoder();
        org.mockito.Mockito.doThrow(decoded(carDecoder, 404, "{\"error\":\"NOT_FOUND\"}"))
                .doThrow(decoded(carDecoder, 503, "")).when(carHoldClient).extend(eq(c), any());

        assertExpired(failureOf(hotelItem(), carItem()), 1);
        PackageItemFailedException outage = failureOf(hotelItem(), carItem());
        assertThat(outage.getItemIndex()).isEqualTo(1);
        assertThat(outage.getCause()).isInstanceOf(com.waylo.packagebookingservice.exception.HotelUnavailableException.class); // 503
    }

    @Test
    void busAndFlightDecoders_goneHoldIsExpired_outageIsNot() {
        var bus = new com.waylo.packagebookingservice.client.BusHoldFeignConfig().busHoldErrorDecoder();
        var flight = new com.waylo.packagebookingservice.client.FlightHoldFeignConfig().flightHoldErrorDecoder();
        var hotel = new com.waylo.packagebookingservice.client.HotelHoldFeignConfig().hotelHoldErrorDecoder();
        assertThat(OrderServiceImpl.holdGone(decoded(bus, 404, ""))).isTrue();
        assertThat(OrderServiceImpl.holdGone(decoded(bus, 409, "{\"error\":\"HOLD_EXPIRED\"}"))).isTrue();
        assertThat(OrderServiceImpl.holdGone(decoded(flight, 409, "{\"error\":\"HOLD_NOT_EXTENDABLE\"}"))).isTrue();
        assertThat(OrderServiceImpl.holdGone(decoded(hotel, 409, ""))).isTrue();
        assertThat(OrderServiceImpl.holdGone(decoded(bus, 500, ""))).isFalse();
        assertThat(OrderServiceImpl.holdGone(decoded(flight, 503, "{\"error\":\"SUPPLIER_UNAVAILABLE\"}"))).isFalse();
        assertThat(OrderServiceImpl.holdGone(decoded(hotel, 503, ""))).isFalse();
    }

    @Test
    void duffelOneAdultFromTheCart_flatFieldsWithoutFlatName_reachTheHold() {
        // live 31.12: web and app carts send flightPassengers [{firstName, lastName}] + passengerBirthDate etc. and no
        // passengerFirstName; the seat service answered PASSENGER_DATA_REQUIRED (BirthDate) because the flat data was dropped
        when(flightHoldClient.hold(any())).thenReturn(duffelHold(UUID.randomUUID(), Instant.now().plusSeconds(14 * 60)));
        duffelExtendAnswers409();
        stubSaves();
        var item = new PackageOrderCreateRequest.Item(OrderItemVertical.FLIGHT, null, null, null, null, null, null, null, null,
                "DFL.off_cart1", null, null, null, null, null, null, null, null, null, null, null, null,
                List.of(new com.waylo.packagebookingservice.dto.FlightPassenger("Deniz", "Yolcu", null, null, null, null)),
                null, null, null, "m", LocalDate.of(1990, 5, 10), "d@example.test", "+905321112233", null, null, null, null);

        service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(item), null, null));

        var captor = org.mockito.ArgumentCaptor.forClass(FlightHoldClient.HoldRequest.class);
        verify(flightHoldClient).hold(captor.capture());
        assertThat(captor.getValue().passengerBirthDate()).isEqualTo(LocalDate.of(1990, 5, 10));
        assertThat(captor.getValue().passengerFirstName()).isEqualTo("Deniz");
    }

    @Test
    void duffelHold_isNotExtended_orderKeepsTheAirlineExpiry_withAHotel() {
        UUID f = UUID.randomUUID(), h = UUID.randomUUID();
        Instant airline = Instant.now().plusSeconds(14 * 60); // created with min(now + 15 min, offer expiry), so always short
        when(flightHoldClient.hold(any())).thenReturn(duffelHold(f, airline));
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hotelHold(h, Instant.now().plusSeconds(300)), null));
        duffelExtendAnswers409();
        stubSaves();

        var r = service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(duffelItem(), hotelItem()), null, null));

        verify(flightHoldClient, never()).extend(any(), any());
        verify(hotelHoldClient).extend(eq(h), any());
        assertThat(r.holdExpiresAt()).isEqualTo(airline); // the earliest hold
        assertThat(r.totalAmount()).isEqualByComparingTo("2699.00");
        verify(flightHoldClient, never()).release(any());
    }

    @Test
    void duffelHoldWithTwoMinutesLeft_failsWith409CartItemExpired_andReleasesIt() {
        UUID f = UUID.randomUUID();
        when(flightHoldClient.hold(any())).thenReturn(duffelHold(f, Instant.now().plusSeconds(120)));
        duffelExtendAnswers409();

        assertThatThrownBy(() -> service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(duffelItem()), null, null)))
                .isInstanceOfSatisfying(PackageItemFailedException.class, e -> {
                    assertThat(e.getItemIndex()).isEqualTo(0);
                    assertThat(e.getCause()).isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.SplitException.class, s -> {
                        assertThat(s.getStatus()).isEqualTo(409);
                        assertThat(s.getCode()).isEqualTo("CART_ITEM_EXPIRED");
                    });
                });
        verify(flightHoldClient, never()).extend(any(), any());
        verify(flightHoldClient).release(f);
        verifyNoInteractions(orderRepository);
    }

    // ---- child fare on INTERNAL flights (FLIGHT-CHILDREN-CONTRACT.md 8, D124) ----

    private static com.waylo.packagebookingservice.dto.FlightPassenger typed(String first, String number, String type,
                                                                           String born) {
        return new com.waylo.packagebookingservice.dto.FlightPassenger(first, "Yilmaz", "PASSPORT", number, "DE", null,
                null, null, born == null ? null : LocalDate.parse(born), null, null, null, null, null, type, null);
    }

    /** The seat service answer: a CHILD hold costs 75 % of 150.00. */
    private FlightHoldClient.Envelope<FlightHoldClient.HoldDto> typedHold(FlightHoldClient.HoldRequest r, List<UUID> taken) {
        var base = flightHold(r).data();
        BigDecimal amount = "CHILD".equals(r.passengerType()) ? new BigDecimal("112.50") : new BigDecimal("150.00");
        var d = new FlightHoldClient.HoldDto(base.holdId(), base.supplier(), base.flightNumber(), base.airline(),
                base.departureAirport(), base.arrivalAirport(), base.departureTime(), base.arrivalTime(), base.cabin(),
                base.seatNumber(), base.passengerFirstName(), base.passengerLastName(), base.currency(), amount,
                base.supplierNetAmount(), base.status(), base.expiresAt(), null, null, base.identityType(),
                base.identityNumber(), base.nationality());
        taken.add(d.holdId());
        return new FlightHoldClient.Envelope<>(true, d, null);
    }

    @Test
    void familyParty_sendsTheTypeOfEverySeatedPassenger_oneItemEach_childAtTheChildFare() {
        List<UUID> taken = new ArrayList<>();
        when(flightHoldClient.hold(any())).thenAnswer(inv -> typedHold(inv.getArgument(0), taken));
        stubSaves();
        // travel 2026-12-01: child 8, teen 15, infant 1
        var r = service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(groupItem("offer",
                typed("Ali", "AB11111", "ADULT", null), typed("Ayse", "AB22222", null, null),
                typed("Can", "AB33333", "CHILD", "2018-05-01"), typed("Ece", "AB44444", "CHILD", "2011-03-01"),
                typed("Bebek", "AB55555", "INFANT", "2025-06-01"))), null, null));

        var captor = org.mockito.ArgumentCaptor.forClass(FlightHoldClient.HoldRequest.class);
        verify(flightHoldClient, times(4)).hold(captor.capture()); // the infant takes no hold
        assertThat(captor.getAllValues()).extracting(FlightHoldClient.HoldRequest::passengerType)
                .containsExactly("ADULT", "ADULT", "CHILD", "CHILD");
        // only the type travels to the seat service, never the birth date
        assertThat(captor.getAllValues()).extracting(FlightHoldClient.HoldRequest::passengerBirthDate).containsOnlyNulls();
        assertThat(r.items()).hasSize(4);
        assertThat(r.items()).extracting(i -> i.grossAmount().toPlainString())
                .containsExactly("150.00", "150.00", "112.50", "112.50");
        assertThat(r.totalAmount()).isEqualByComparingTo("525.00");
        verify(flightHoldClient, never()).release(any());
    }

    @Test
    void adultTypedAsChild_422AgeMismatch_everyHoldReleased_noOrderRow() {
        UUID h = UUID.randomUUID();
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hotelHold(h), null));
        List<UUID> taken = new ArrayList<>();
        when(flightHoldClient.hold(any())).thenAnswer(inv -> typedHold(inv.getArgument(0), taken));

        PackageItemFailedException e = failure(hotelItem(), groupItem("offer",
                typed("Ali", "AB11111", "ADULT", null), typed("Can", "AB33333", "CHILD", "2018-05-01"),
                typed("Veli", "AB66666", "CHILD", "1990-01-01"))); // 36 years old as a child

        assertThat(e.getItemIndex()).isEqualTo(1);
        assertThat(e.getCause()).isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.BusinessRuleException.class,
                c -> assertThat(c.getRuleCode()).isEqualTo("PASSENGER_AGE_MISMATCH"));
        assertThat(e.getCause().getMessage()).isEqualTo("Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor.")
                .doesNotContain("1990").doesNotContain("AB66666");
        assertThat(taken).hasSize(3);
        for (UUID id : taken) verify(flightHoldClient).release(id);
        verify(hotelHoldClient).release(h);
        verifyNoInteractions(orderRepository, orderItemRepository);
    }

    @Test
    void childWithoutBirthDateOrTooYoung_422_everyHoldReleased() {
        for (String born : new String[] {null, "2025-06-01", "2008-01-01"}) { // none, infant age, 18
            org.mockito.Mockito.reset(flightHoldClient);
            List<UUID> taken = new ArrayList<>();
            when(flightHoldClient.hold(any())).thenAnswer(inv -> typedHold(inv.getArgument(0), taken));
            PackageItemFailedException e = failure(groupItem("offer", typed("Ali", "AB11111", "ADULT", null),
                    typed("Can", "AB33333", "CHILD", born)));
            assertThat(((com.waylo.packagebookingservice.exception.BusinessRuleException) e.getCause()).getRuleCode()).isEqualTo("PASSENGER_AGE_MISMATCH");
            assertThat(taken).hasSize(2);
            for (UUID id : taken) verify(flightHoldClient).release(id);
        }
        verifyNoInteractions(orderRepository);
    }

    @Test
    void adultsOnlyList_sendsAdult_flatFlightItemSendsNoType() {
        List<UUID> taken = new ArrayList<>();
        when(flightHoldClient.hold(any())).thenAnswer(inv -> typedHold(inv.getArgument(0), taken));
        stubSaves();
        service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(groupItem("offer",
                passenger("Ali", "AB11111", null))), null, null));
        service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(
                flightItem("PASSPORT", "AB12345", "DE")), null, null));
        var captor = org.mockito.ArgumentCaptor.forClass(FlightHoldClient.HoldRequest.class);
        verify(flightHoldClient, times(2)).hold(captor.capture());
        assertThat(captor.getAllValues()).extracting(FlightHoldClient.HoldRequest::passengerType)
                .containsExactly("ADULT", null);
    }

    @Test
    void sixthOpenOrderIsRefusedBeforeAnyHoldIsTaken() {
        // abuse check 01.01.2027: the limit is checked first, nothing is held for a refused order
        OpenOrderLimit limit = org.mockito.Mockito.mock(OpenOrderLimit.class);
        org.mockito.Mockito.doThrow(new com.waylo.packagebookingservice.exception.BusinessRuleException(OpenOrderLimit.CODE,
                OpenOrderLimit.text(5))).when(limit).check(customer);
        service.setOpenOrderLimit(limit);
        assertThatThrownBy(() -> service.createPackageOrder(customer, new PackageOrderCreateRequest(List.of(hotelItem()), null, null)))
                .isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.BusinessRuleException.class, e -> {
                    assertThat(e.getRuleCode()).isEqualTo("TOO_MANY_OPEN_ORDERS");
                    assertThat(e.getMessage()).isEqualTo("Ödeme bekleyen 5 siparişiniz var. Yeni sipariş için birini ödeyin ya da iptal edin.");
                });
        verifyNoInteractions(hotelHoldClient, carHoldClient, flightHoldClient, orderRepository);
    }
}
