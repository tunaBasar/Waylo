package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.dto.OrderCreateRequest;
import com.waylo.packagebookingservice.dto.OrderItemCreateRequest;
import com.waylo.packagebookingservice.dto.OrderResponse;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.orm.ObjectOptimisticLockingFailureException;

import com.waylo.packagebookingservice.client.HotelHoldClient;
import com.waylo.packagebookingservice.dto.HotelOrderCreateRequest;
import com.waylo.packagebookingservice.exception.HotelRejectedException;
import com.waylo.packagebookingservice.exception.HotelUnavailableException;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OrderServiceImplTest {

    @Mock
    private OrderRepository orderRepository;
    @Mock
    private OrderItemRepository orderItemRepository;
    @Mock
    private OrderEventPublisher eventPublisher;

    @Mock
    private com.waylo.packagebookingservice.client.HotelHoldClient hotelHoldClient;

    @Mock
    private com.waylo.packagebookingservice.client.CarHoldClient carHoldClient;

    @Mock
    private com.waylo.packagebookingservice.client.BusHoldClient busHoldClient;

    @Mock
    private com.waylo.packagebookingservice.client.FlightHoldClient flightHoldClient;

    private static final UUID SELLER = UUID.randomUUID();

    @Mock
    private com.waylo.packagebookingservice.client.PaymentEscrowClient paymentEscrowClient;

    @Mock
    private VoucherService voucherService;

    @Mock
    private com.waylo.packagebookingservice.client.PricingClient pricingClient;

    private OrderServiceImpl service;

    private final UUID customerId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        service = new OrderServiceImpl(orderRepository, orderItemRepository, eventPublisher, hotelHoldClient, carHoldClient, busHoldClient, flightHoldClient, SELLER.toString(), paymentEscrowClient, voucherService, new PricingApplier(pricingClient), new CancellationPolicyResolver("", "", "NON_REFUNDABLE", "", "FREE_UNTIL", "24"), org.mockito.Mockito.mock(com.waylo.packagebookingservice.repository.OrderSplitRepository.class), org.mockito.Mockito.mock(com.waylo.packagebookingservice.repository.OrderSplitShareRepository.class), org.mockito.Mockito.mock(com.waylo.packagebookingservice.client.CrmClient.class), org.mockito.Mockito.mock(com.waylo.packagebookingservice.client.CheckinClient.class));
    }

    private OrderItemCreateRequest validItem(String currency) {
        return new OrderItemCreateRequest(
                OrderItemVertical.CAR, UUID.randomUUID(), UUID.randomUUID(),
                "Deluxe room, 2 nights", new BigDecimal("100.00"), 2, currency);
    }

    private Order persistedOrder(UUID id, UUID customer, OrderStatus status, long version) {
        Order order = new Order();
        order.setId(id);
        order.setCustomerId(customer);
        order.setCurrency("USD");
        order.setStatus(status);
        order.setTotalAmount(new BigDecimal("200.00"));
        order.setVersion(version);
        return order;
    }

    // --- flight ---

    private com.waylo.packagebookingservice.client.FlightHoldClient.HoldDto flightHold(UUID holdId) {
        return new com.waylo.packagebookingservice.client.FlightHoldClient.HoldDto(holdId, "INTERNAL", "TK100", "THY", "IST", "ESB",
                Instant.parse("2026-11-10T06:30:00Z"), Instant.parse("2026-11-10T07:30:00Z"), "ECONOMY", "12A", "Ali", "Yilmaz",
                "TRY", new BigDecimal("150.00"), BigDecimal.ZERO, "HELD", Instant.now().plusSeconds(900), null, null,
                "TCKN", TCKN, null);
    }

    private com.waylo.packagebookingservice.dto.FlightOrderCreateRequest flightRequest() {
        return flightRequest("TCKN", " " + TCKN + " ", null);
    }

    private static final String TCKN = BusPassengerIdentityTest.tckn("123456789");

    private com.waylo.packagebookingservice.dto.FlightOrderCreateRequest flightRequest(String type, String number, String nationality) {
        return new com.waylo.packagebookingservice.dto.FlightOrderCreateRequest("offer", "12A", "Ali", "Yilmaz", null,
                type, number, nationality);
    }


    private com.waylo.packagebookingservice.dto.BusOrderCreateRequest busRequest() {
        return new com.waylo.packagebookingservice.dto.BusOrderCreateRequest(UUID.randomUUID(), 0, 2, List.of(
                new com.waylo.packagebookingservice.dto.BusOrderCreateRequest.Passenger(5, "Ali Veli", "MALE", "TCKN", "10000000146", null),
                new com.waylo.packagebookingservice.dto.BusOrderCreateRequest.Passenger(6, "Ayse Veli", "FEMALE", "PASSPORT", "ab 123456", "de")), null);
    }

    private com.waylo.packagebookingservice.client.BusHoldClient.HoldDto busHold(UUID holdId) {
        return new com.waylo.packagebookingservice.client.BusHoldClient.HoldDto(holdId, SELLER, UUID.randomUUID(), 0, 2,
                UUID.randomUUID(), UUID.randomUUID(), "Istanbul", "Ankara", "Esenler", "ASTI", "Acme Bus",
                java.time.LocalDateTime.of(2027, 2, 2, 22, 0), java.time.LocalDateTime.of(2027, 2, 3, 5, 0), List.of(5, 6),
                "TRY", new BigDecimal("1500.00"), "HELD", Instant.now().plusSeconds(900));
    }

    @Test
    void createBus_buildsOrderFromHoldOnly() {
        UUID holdId = UUID.randomUUID();
        when(busHoldClient.hold(any())).thenReturn(new com.waylo.packagebookingservice.client.BusHoldClient.Envelope<>(true, busHold(holdId), null));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.saveAndFlush(any(OrderItem.class))).thenAnswer(inv -> inv.getArgument(0));

        OrderResponse response = service.createBusOrder(customerId, busRequest());

        assertThat(response.totalAmount()).isEqualByComparingTo("1500.00");
        var item = response.items().get(0);
        assertThat(item.vertical()).isEqualTo(OrderItemVertical.BUS);
        assertThat(item.supplierOrganizationId()).isEqualTo(SELLER);
        assertThat(item.fulfillmentRef()).isEqualTo(holdId);
        assertThat(item.description()).isEqualTo("Istanbul - Ankara, 02.02.2027 22:00, biniş Esenler, koltuk 5, 6");
    }

    @Test
    void createBus_releasesHoldWhenOrderSaveFails() {
        UUID holdId = UUID.randomUUID();
        when(busHoldClient.hold(any())).thenReturn(new com.waylo.packagebookingservice.client.BusHoldClient.Envelope<>(true, busHold(holdId), null));
        when(orderRepository.saveAndFlush(any(Order.class))).thenThrow(new IllegalStateException("db down"));
        assertThatThrownBy(() -> service.createBusOrder(customerId, busRequest())).isInstanceOf(IllegalStateException.class);
        verify(busHoldClient).release(holdId);
    }

    @Test
    void createBus_withoutHoldNoOrder() {
        when(busHoldClient.hold(any())).thenThrow(new com.waylo.packagebookingservice.exception.BusRejectedException(409, "SEAT_TAKEN", "x"));
        assertThatThrownBy(() -> service.createBusOrder(customerId, busRequest()))
                .isInstanceOf(com.waylo.packagebookingservice.exception.BusRejectedException.class);
        verifyNoInteractions(orderRepository);
    }

    @Test
    void markPaid_confirmsBusHold() {
        UUID orderId = UUID.randomUUID();
        UUID holdId = UUID.randomUUID();
        Order order = persistedOrder(orderId, customerId, OrderStatus.PENDING, 0);
        OrderItem item = new OrderItem();
        item.setId(UUID.randomUUID());
        item.setVertical(OrderItemVertical.BUS);
        item.setFulfillmentRef(holdId);
        item.setUnitAmount(new BigDecimal("1500.00"));
        item.setQuantity(1);
        item.setCurrency("TRY");
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        service.markPaid(orderId);
        verify(busHoldClient).confirm(holdId);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.CONFIRMED);
    }

    @Test
    void cancel_releasesBusHold() {
        UUID orderId = UUID.randomUUID();
        UUID holdId = UUID.randomUUID();
        Order order = persistedOrder(orderId, customerId, OrderStatus.PENDING, 0);
        OrderItem item = new OrderItem();
        item.setId(UUID.randomUUID());
        item.setVertical(OrderItemVertical.BUS);
        item.setFulfillmentRef(holdId);
        item.setUnitAmount(new BigDecimal("1500.00"));
        item.setQuantity(1);
        item.setCurrency("TRY");
        item.setDescription("x");
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        service.cancel(customerId, orderId, null);
        verify(busHoldClient).release(holdId);
    }

    @Test
    void createFlight_buildsOrderFromHoldOnly() {
        UUID holdId = UUID.randomUUID();
        when(flightHoldClient.hold(any())).thenReturn(new com.waylo.packagebookingservice.client.FlightHoldClient.Envelope<>(true, flightHold(holdId), null));
        when(orderItemRepository.findByFulfillmentRef(holdId)).thenReturn(List.of());
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.saveAndFlush(any(OrderItem.class))).thenAnswer(inv -> inv.getArgument(0));

        OrderResponse response = service.createFlightOrder(customerId, flightRequest());

        assertThat(response.totalAmount()).isEqualByComparingTo("150.00");
        var item = response.items().get(0);
        assertThat(item.vertical()).isEqualTo(OrderItemVertical.FLIGHT);
        assertThat(item.supplierOrganizationId()).isEqualTo(SELLER);
        assertThat(item.fulfillmentRef()).isEqualTo(holdId);
        assertThat(item.description()).startsWith("TK100 IST-ESB, 10.11.2026 09:30").endsWith("koltuk 12A");
        assertThat(item.flight().passengerLastName()).isEqualTo("Yilmaz");
        assertThat(item.flight().arrivalAt()).isEqualTo(Instant.parse("2026-11-10T07:30:00Z"));
        assertThat(item.flight().pnr()).isNull();
        assertThat(item.flight().identityType()).isEqualTo("TCKN");
        assertThat(item.flight().identityNumber()).isEqualTo("*******" + TCKN.substring(7));
    }

    // FLIGHT-AGENT-CONTRACT.md 1.1: one passenger leg carries the service fee, the order total includes it
    @Test
    void createFlight_addsServiceFeeToTotalAndItem() {
        UUID holdId = UUID.randomUUID();
        when(pricingClient.serviceFee("FLIGHT")).thenReturn(new com.waylo.packagebookingservice.client.PricingClient.ServiceFee("FLIGHT", new BigDecimal("49.00"), "TRY", true));
        when(flightHoldClient.hold(any())).thenReturn(new com.waylo.packagebookingservice.client.FlightHoldClient.Envelope<>(true, flightHold(holdId), null));
        when(orderItemRepository.findByFulfillmentRef(holdId)).thenReturn(List.of());
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.saveAndFlush(any(OrderItem.class))).thenAnswer(inv -> inv.getArgument(0));

        OrderResponse response = service.createFlightOrder(customerId, flightRequest());

        assertThat(response.totalAmount()).isEqualByComparingTo("199.00");
        assertThat(response.items().get(0).serviceFeeAmount()).isEqualByComparingTo("49.00");
        assertThat(response.items().get(0).subtotal()).isEqualByComparingTo("150.00"); // escrow base stays the fare
    }

    @Test
    void createFlight_serviceFeeOff_noFeeLine() {
        UUID holdId = UUID.randomUUID();
        when(pricingClient.serviceFee("FLIGHT")).thenReturn(new com.waylo.packagebookingservice.client.PricingClient.ServiceFee("FLIGHT", new BigDecimal("49.00"), "TRY", false));
        when(flightHoldClient.hold(any())).thenReturn(new com.waylo.packagebookingservice.client.FlightHoldClient.Envelope<>(true, flightHold(holdId), null));
        when(orderItemRepository.findByFulfillmentRef(holdId)).thenReturn(List.of());
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.saveAndFlush(any(OrderItem.class))).thenAnswer(inv -> inv.getArgument(0));

        OrderResponse response = service.createFlightOrder(customerId, flightRequest());

        assertThat(response.totalAmount()).isEqualByComparingTo("150.00");
        assertThat(response.items().get(0).serviceFeeAmount()).isNull();
    }

    // FLIGHT-AGENT-CONTRACT.md 1.4: airline/Waylo cancel refunds the fare in full whatever the policy, fee goes into the event
    @Test
    void carrierCancelFlight_fullRefundAndEventIncludesFee() {
        UUID orderId = UUID.randomUUID();
        OrderItem item = new OrderItem();
        item.setId(UUID.randomUUID());
        item.setOrderId(orderId);
        item.setVertical(OrderItemVertical.FLIGHT);
        item.setFlightNumber("TK100");
        item.setDepartureAt(Instant.parse("2026-11-10T06:30:00Z"));
        item.setUnitAmount(new BigDecimal("100.00"));
        item.setQuantity(1);
        item.setCurrency("TRY");
        item.setDescription("x");
        item.setServiceFeeAmount(new BigDecimal("49.00"));
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(persistedOrder(orderId, customerId, OrderStatus.CONFIRMED, 0L)));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item));
        when(paymentEscrowClient.cancel(eq(item.getId()), argThat(p -> "FREE_CANCELLATION".equals(p.policy()))))
                .thenReturn(env(dto(true, "REFUND", "100.00")));

        assertThat(service.carrierCancelFlight(orderId, "tk100", "Uçuş havayolu tarafından iptal edildi"))
                .containsExactly(new OrderService.CarrierFee(item.getId(), new BigDecimal("49.00")));

        assertThat(item.getCancelOutcome()).isEqualTo("REFUND");
        assertThat(item.isCarrierCancelled()).isTrue();
        var ev = ArgumentCaptor.forClass(com.waylo.packagebookingservice.event.OrderCancelledEvent.class);
        verify(eventPublisher).publishOrderCancelled(ev.capture());
        assertThat(ev.getValue().getRefundAmount()).isEqualByComparingTo("149.00");
    }

    @Test
    void carrierCancelFlight_otherFlightOrUnpaid_noop() {
        UUID orderId = UUID.randomUUID();
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(persistedOrder(orderId, customerId, OrderStatus.PENDING, 0L)));

        assertThat(service.carrierCancelFlight(orderId, null, null)).isEmpty();
        verifyNoInteractions(paymentEscrowClient);
    }

    @Test
    void createFlight_passesNormalizedIdentityToHoldAndStoresItFull() {
        UUID holdId = UUID.randomUUID();
        when(flightHoldClient.hold(any())).thenReturn(new com.waylo.packagebookingservice.client.FlightHoldClient.Envelope<>(true, flightHold(holdId), null));
        when(orderItemRepository.findByFulfillmentRef(holdId)).thenReturn(List.of());
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.saveAndFlush(any(OrderItem.class))).thenAnswer(inv -> inv.getArgument(0));

        OrderResponse response = service.createFlightOrder(customerId, flightRequest("PASSPORT", "ab 12345", "de"));

        var hold = ArgumentCaptor.forClass(com.waylo.packagebookingservice.client.FlightHoldClient.HoldRequest.class);
        verify(flightHoldClient).hold(hold.capture());
        assertThat(hold.getValue().identityType()).isEqualTo("PASSPORT");
        assertThat(hold.getValue().identityNumber()).isEqualTo("AB12345");
        assertThat(hold.getValue().nationality()).isEqualTo("DE");
        var saved = ArgumentCaptor.forClass(OrderItem.class);
        verify(orderItemRepository).saveAndFlush(saved.capture());
        assertThat(saved.getValue().getPassengerIdentityNumber()).isEqualTo("AB12345");
        assertThat(saved.getValue().getPassengerNationality()).isEqualTo("DE");
        assertThat(response.items().get(0).flight().identityNumber()).isEqualTo("****2345");
        assertThat(response.items().get(0).flight().nationality()).isEqualTo("DE");
    }

    @Test
    void createFlight_invalidIdentityRejectedBeforeHold() {
        String off = TCKN.substring(0, 10) + (char) ('0' + (TCKN.charAt(10) - '0' + 1) % 10);
        for (var r : List.of(flightRequest("TCKN", off, null), flightRequest("PASSPORT", "AB12345", "TR"),
                flightRequest("PASSPORT", "AB1", "DE"), flightRequest("TCKN", " ", null))) {
            assertThatThrownBy(() -> service.createFlightOrder(customerId, r))
                    .isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.InvalidIdentityException.class,
                            e -> {
                                assertThat(e.getCode()).isEqualTo("INVALID_IDENTITY");
                                assertThat(e.getMessage()).doesNotContain("AB12345").doesNotContain(off);
                            });
        }
        verifyNoInteractions(flightHoldClient);
    }

    @Test
    void createFlight_releasesHoldWhenOrderSaveFails() {
        UUID holdId = UUID.randomUUID();
        when(flightHoldClient.hold(any())).thenReturn(new com.waylo.packagebookingservice.client.FlightHoldClient.Envelope<>(true, flightHold(holdId), null));
        when(orderItemRepository.findByFulfillmentRef(holdId)).thenReturn(List.of());
        when(orderRepository.saveAndFlush(any(Order.class))).thenThrow(new IllegalStateException("db down"));
        assertThatThrownBy(() -> service.createFlightOrder(customerId, flightRequest())).isInstanceOf(IllegalStateException.class);
        verify(flightHoldClient).release(holdId);
    }

    @Test
    void createFlight_withoutHoldNoOrder() {
        when(flightHoldClient.hold(any())).thenThrow(new com.waylo.packagebookingservice.exception.FlightRejectedException(409, "OFFER_EXPIRED", "x"));
        assertThatThrownBy(() -> service.createFlightOrder(customerId, flightRequest()))
                .isInstanceOf(com.waylo.packagebookingservice.exception.FlightRejectedException.class);
        verifyNoInteractions(orderRepository);
    }

    @Test
    void createFlight_noSellerConfigured_422() {
        OrderServiceImpl noSeller = new OrderServiceImpl(orderRepository, orderItemRepository, eventPublisher, hotelHoldClient,
                carHoldClient, busHoldClient, flightHoldClient, "", paymentEscrowClient, voucherService, new PricingApplier(pricingClient), new CancellationPolicyResolver("", "", "NON_REFUNDABLE", "", "FREE_UNTIL", "24"), org.mockito.Mockito.mock(com.waylo.packagebookingservice.repository.OrderSplitRepository.class), org.mockito.Mockito.mock(com.waylo.packagebookingservice.repository.OrderSplitShareRepository.class), org.mockito.Mockito.mock(com.waylo.packagebookingservice.client.CrmClient.class), org.mockito.Mockito.mock(com.waylo.packagebookingservice.client.CheckinClient.class));
        assertThatThrownBy(() -> noSeller.createFlightOrder(customerId, flightRequest()))
                .isInstanceOf(BusinessRuleException.class);
        verifyNoInteractions(flightHoldClient);
    }

    @Test
    void markPaid_confirmsFlightHoldAndCopiesTicket() {
        UUID orderId = UUID.randomUUID();
        UUID holdId = UUID.randomUUID();
        Order order = persistedOrder(orderId, customerId, OrderStatus.PENDING, 0);
        OrderItem item = new OrderItem();
        item.setId(UUID.randomUUID());
        item.setVertical(OrderItemVertical.FLIGHT);
        item.setFulfillmentRef(holdId);
        item.setUnitAmount(new BigDecimal("150.00"));
        item.setQuantity(1);
        item.setCurrency("TRY");
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        var confirmed = new com.waylo.packagebookingservice.client.FlightHoldClient.HoldDto(holdId, "INTERNAL", "TK100", "THY", "IST", "ESB",
                Instant.parse("2026-11-10T06:30:00Z"), Instant.parse("2026-11-10T07:30:00Z"), "ECONOMY", "12A", "Ali", "Yilmaz",
                "TRY", new BigDecimal("150.00"), BigDecimal.ZERO, "CONFIRMED", Instant.now(), "ABC234", "WL12345678901",
                "TCKN", TCKN, null);
        when(flightHoldClient.confirm(holdId)).thenReturn(new com.waylo.packagebookingservice.client.FlightHoldClient.Envelope<>(true, confirmed, null));

        service.markPaid(orderId);

        assertThat(item.getPnr()).isEqualTo("ABC234");
        assertThat(item.getTicketNumber()).isEqualTo("WL12345678901");
        assertThat(order.getStatus()).isEqualTo(OrderStatus.CONFIRMED);
    }

    // --- create ---

    @Test
    void create_noIdentity_throwsAuthenticationRequired() {
        OrderCreateRequest request = new OrderCreateRequest(customerId, "USD", null, null, List.of(validItem("USD")));
        assertThatThrownBy(() -> service.create(null, request))
                .isInstanceOf(AuthenticationRequiredException.class);
        verifyNoInteractions(orderRepository);
    }

    @Test
    void create_customerMismatch_throwsAccessDenied() {
        OrderCreateRequest request = new OrderCreateRequest(UUID.randomUUID(), "USD", null, null, List.of(validItem("USD")));
        assertThatThrownBy(() -> service.create(customerId, request))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(orderRepository);
    }

    @Test
    void create_itemCurrencyMismatch_throwsBusinessRule422() {
        OrderCreateRequest request = new OrderCreateRequest(customerId, "USD", null, null, List.of(validItem("EUR")));
        assertThatThrownBy(() -> service.create(customerId, request))
                .isInstanceOf(BusinessRuleException.class)
                .extracting(ex -> ((BusinessRuleException) ex).getRuleCode())
                .isEqualTo("CURRENCY_MISMATCH");
        verifyNoInteractions(orderRepository);
    }

    @Test
    void create_valid_savesOrderAndItemComputesTotalAndPublishesEvent() {
        OrderCreateRequest request = new OrderCreateRequest(customerId, "USD", null, "note", List.of(validItem("USD")));

        when(orderRepository.save(any(Order.class))).thenAnswer(inv -> {
            Order o = inv.getArgument(0);
            o.setId(UUID.randomUUID());
            o.setVersion(0L);
            return o;
        });
        when(orderItemRepository.save(any(OrderItem.class))).thenAnswer(inv -> inv.getArgument(0));

        OrderResponse response = service.create(customerId, request);

        assertThat(response.customerId()).isEqualTo(customerId);
        assertThat(response.status()).isEqualTo(OrderStatus.PENDING);
        assertThat(response.totalAmount()).isEqualByComparingTo("200.00");
        assertThat(response.items()).hasSize(1);
        assertThat(response.items().get(0).subtotal()).isEqualByComparingTo("200.00");

        ArgumentCaptor<Order> orderCaptor = ArgumentCaptor.forClass(Order.class);
        verify(orderRepository).save(orderCaptor.capture());
        assertThat(orderCaptor.getValue().getTotalAmount()).isEqualByComparingTo("200.00");

        verify(eventPublisher).publishOrderCreated(any());
    }

    // --- getById ---

    @Test
    void getById_noIdentity_throwsAuthenticationRequired() {
        assertThatThrownBy(() -> service.getById(null, UUID.randomUUID()))
                .isInstanceOf(AuthenticationRequiredException.class);
    }

    @Test
    void getById_notFound_throwsResourceNotFound() {
        UUID orderId = UUID.randomUUID();
        when(orderRepository.findById(orderId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.getById(customerId, orderId))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void getById_otherCustomer_throwsAccessDenied() {
        UUID orderId = UUID.randomUUID();
        Order order = persistedOrder(orderId, UUID.randomUUID(), OrderStatus.PENDING, 0L);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        assertThatThrownBy(() -> service.getById(customerId, orderId))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void getById_owner_returnsOrderWithItems() {
        UUID orderId = UUID.randomUUID();
        Order order = persistedOrder(orderId, customerId, OrderStatus.PENDING, 0L);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of());

        OrderResponse response = service.getById(customerId, orderId);
        assertThat(response.id()).isEqualTo(orderId);
    }

    // --- listOwn ---

    @Test
    void listOwn_returnsOnlyOwnOrders_newestFirst() {
        // F76: the list comes from the createdAt-desc query; the unsorted findByCustomerId put a new unpaid order 13th.
        Order order = persistedOrder(UUID.randomUUID(), customerId, OrderStatus.PENDING, 0L);
        when(orderRepository.findByCustomerIdOrderByCreatedAtDesc(customerId)).thenReturn(List.of(order));
        when(orderItemRepository.findByOrderId(order.getId())).thenReturn(List.of());

        List<OrderResponse> result = service.listOwn(customerId);
        assertThat(result).hasSize(1);
        assertThat(result.get(0).customerId()).isEqualTo(customerId);
        verify(orderRepository, never()).findByCustomerId(customerId);
    }

    // --- cancel ---

    @Test
    void cancel_alreadyCancelled_throwsBusinessRule() {
        UUID orderId = UUID.randomUUID();
        Order order = persistedOrder(orderId, customerId, OrderStatus.CANCELLED, 0L);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));

        assertThatThrownBy(() -> service.cancel(customerId, orderId, null))
                .isInstanceOf(BusinessRuleException.class)
                .extracting(ex -> ((BusinessRuleException) ex).getRuleCode())
                .isEqualTo("ALREADY_CANCELLED");
    }

    @Test
    void cancel_failedState_throwsBusinessRuleTerminalState() {
        UUID orderId = UUID.randomUUID();
        Order order = persistedOrder(orderId, customerId, OrderStatus.FAILED, 0L);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));

        assertThatThrownBy(() -> service.cancel(customerId, orderId, null))
                .isInstanceOf(BusinessRuleException.class)
                .extracting(ex -> ((BusinessRuleException) ex).getRuleCode())
                .isEqualTo("TERMINAL_STATE");
    }

    @Test
    void cancel_staleExpectedVersion_throwsOptimisticLocking409() {
        UUID orderId = UUID.randomUUID();
        Order order = persistedOrder(orderId, customerId, OrderStatus.PENDING, 5L);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));

        assertThatThrownBy(() -> service.cancel(customerId, orderId, 4L))
                .isInstanceOf(ObjectOptimisticLockingFailureException.class);
        verify(orderRepository, never()).save(any());
    }

    @Test
    void cancel_otherCustomer_throwsAccessDenied() {
        UUID orderId = UUID.randomUUID();
        Order order = persistedOrder(orderId, UUID.randomUUID(), OrderStatus.PENDING, 0L);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));

        assertThatThrownBy(() -> service.cancel(customerId, orderId, null))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void cancel_valid_setsStatusCancelledAndPublishesEvent() {
        UUID orderId = UUID.randomUUID();
        Order order = persistedOrder(orderId, customerId, OrderStatus.PENDING, 3L);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of());

        OrderResponse response = service.cancel(customerId, orderId, 3L);

        assertThat(response.status()).isEqualTo(OrderStatus.CANCELLED);
        verify(eventPublisher).publishOrderCancelled(any());
    }

    @Test
    void paidEvent_itemsCarrySupplierOrganizationId() throws Exception {
        UUID orgA = UUID.randomUUID();
        UUID orgB = UUID.randomUUID();
        OrderItem a = new OrderItem();
        a.setVertical(OrderItemVertical.HOTEL); a.setSupplierOrganizationId(orgA);
        a.setDescription("Otel A"); a.setUnitAmount(new BigDecimal("100")); a.setQuantity(1);
        OrderItem b = new OrderItem();
        b.setVertical(OrderItemVertical.CAR); b.setSupplierOrganizationId(orgB);
        b.setDescription("Araba B"); b.setUnitAmount(new BigDecimal("50")); b.setQuantity(1);
        Order order = persistedOrder(UUID.randomUUID(), customerId, OrderStatus.CONFIRMED, 1L);

        java.lang.reflect.Method m = OrderServiceImpl.class.getDeclaredMethod("paidEvent", Order.class, List.class);
        m.setAccessible(true);
        com.waylo.packagebookingservice.event.OrderPaidEvent ev =
                (com.waylo.packagebookingservice.event.OrderPaidEvent) m.invoke(service, order, List.of(a, b));

        assertThat(ev.getItems()).extracting(com.waylo.packagebookingservice.event.OrderPaidEvent.Item::supplierOrganizationId)
                .containsExactly(orgA, orgB);
    }

    // --- hotel orders ---

    private final UUID quoteId = UUID.randomUUID();
    private final UUID orgId = UUID.randomUUID();

    private HotelHoldClient.HoldDto hold() {
        return new HotelHoldClient.HoldDto(UUID.randomUUID(), quoteId, UUID.randomUUID(), orgId, UUID.randomUUID(),
                UUID.randomUUID(), LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 3), 2, 1, "HELD",
                "EUR", new BigDecimal("321.50"), Instant.parse("2026-12-01T10:00:00Z"), "FREE_CANCELLATION", 2, "Waylo Boutique Antalya", "Standart oda", 2, java.util.List.of(4, 9));
    }

    private void stubSaves() {
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> {
            Order o = inv.getArgument(0);
            o.setVersion(0L);
            return o;
        });
        when(orderItemRepository.saveAndFlush(any(OrderItem.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    void createHotelOrder_buildsEverythingFromHold() {
        HotelHoldClient.HoldDto hold = hold();
        when(orderRepository.findByCustomerIdAndQuoteId(customerId, quoteId)).thenReturn(List.of());
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hold, null));
        stubSaves();

        OrderResponse r = service.createHotelOrder(customerId, new HotelOrderCreateRequest(quoteId, "hi", null, null, null));

        ArgumentCaptor<HotelHoldClient.HoldRequest> req = ArgumentCaptor.forClass(HotelHoldClient.HoldRequest.class);
        verify(hotelHoldClient).hold(req.capture());
        assertThat(req.getValue().quoteId()).isEqualTo(quoteId);
        assertThat(req.getValue().principalUserId()).isEqualTo(customerId);
        assertThat(req.getValue().idempotencyKey()).isNotBlank().hasSizeLessThanOrEqualTo(100);

        ArgumentCaptor<Order> oc = ArgumentCaptor.forClass(Order.class);
        verify(orderRepository).saveAndFlush(oc.capture());
        assertThat(oc.getValue().getId()).isEqualTo(req.getValue().orderCorrelationId());

        assertThat(r.status()).isEqualTo(OrderStatus.PENDING);
        assertThat(r.currency()).isEqualTo("EUR");
        assertThat(r.totalAmount()).isEqualByComparingTo("321.50");
        assertThat(r.holdExpiresAt()).isEqualTo(hold.expiresAt());
        var item = r.items().get(0);
        assertThat(item.vertical()).isEqualTo(OrderItemVertical.HOTEL);
        assertThat(item.productRef()).isEqualTo(hold.roomTypeId());
        assertThat(item.fulfillmentRef()).isEqualTo(hold.holdId());
        assertThat(item.supplierOrganizationId()).isEqualTo(orgId);
        assertThat(item.cancellationPolicy()).isEqualTo("FREE_UNTIL");
        assertThat(item.cancelFreeHoursBefore()).isEqualTo(48);
        assertThat(item.freeCancellationUntil()).isEqualTo(Instant.parse("2026-11-28T21:00:00Z"));
        assertThat(item.unitAmount()).isEqualByComparingTo("321.50");
        assertThat(item.quantity()).isEqualTo(1);
        assertThat(item.description()).isEqualTo("Waylo Boutique Antalya · Standart oda · 01.12.2026-03.12.2026, 2 gece, 1 oda");
        verify(eventPublisher).publishOrderCreated(any());
    }

    @Test
    void createHotelOrder_freeCancellationWithoutDays_untilIsCheckInStart() {
        HotelHoldClient.HoldDto h = hold();
        HotelHoldClient.HoldDto noDays = new HotelHoldClient.HoldDto(h.holdId(), h.quoteId(), h.hotelId(), h.organizationId(),
                h.roomTypeId(), h.ratePlanId(), h.checkIn(), h.checkOut(), h.nights(), h.rooms(), h.status(), h.currency(),
                h.totalAmount(), h.expiresAt(), "FREE_CANCELLATION", null, null, null, 2, java.util.List.of());
        when(orderRepository.findByCustomerIdAndQuoteId(customerId, quoteId)).thenReturn(List.of());
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, noDays, null));
        stubSaves();

        var item = service.createHotelOrder(customerId, new HotelOrderCreateRequest(quoteId, null, null, null, null)).items().get(0);

        assertThat(item.description()).isEqualTo("01.12.2026-03.12.2026, 2 gece, 1 oda");
        assertThat(item.cancellationPolicy()).isEqualTo("FREE_CANCELLATION");
        assertThat(item.freeCancellationUntil()).isEqualTo(Instant.parse("2026-11-30T21:00:00Z"));
    }

    @Test
    void createHotelOrder_storesGuestsAndLeadGuestName() {
        when(orderRepository.findByCustomerIdAndQuoteId(customerId, quoteId)).thenReturn(List.of());
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hold(), null));
        stubSaves();

        var item = service.createHotelOrder(customerId,
                new HotelOrderCreateRequest(quoteId, null, null, "  Şule-Ayşe ", "O'Brien")).items().get(0);

        assertThat(item.adults()).isEqualTo(2);
        assertThat(item.childrenCount()).isEqualTo(2);
        assertThat(item.guestFirstName()).isEqualTo("Şule-Ayşe");
        assertThat(item.guestLastName()).isEqualTo("O'Brien");
        assertThat(item.checkIn()).isEqualTo(java.time.LocalDate.of(2026, 12, 1));
        assertThat(item.checkOut()).isEqualTo(java.time.LocalDate.of(2026, 12, 3));
    }

    @Test
    void createHotelOrder_keepsTheRoomSplitOfTheHold_andOldHoldsShowNone() {
        // D121: the hotel split 3 adults and 3 children over 2 rooms with its child limit; the order keeps exactly that
        when(orderRepository.findByCustomerIdAndQuoteId(customerId, quoteId)).thenReturn(List.of());
        var h = hold();
        var split = new HotelHoldClient.HoldDto(h.holdId(), h.quoteId(), h.hotelId(), h.organizationId(), h.roomTypeId(), h.ratePlanId(),
                h.checkIn(), h.checkOut(), h.nights(), 2, h.status(), h.currency(), h.totalAmount(), h.expiresAt(),
                h.cancellationPolicy(), h.freeCancellationDaysBefore(), h.hotelName(), h.roomTypeName(), 3, List.of(7, 3, 12),
                List.of(new HotelHoldClient.RoomGuest(2, List.of(7)), new HotelHoldClient.RoomGuest(1, List.of(3, 12))));
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, split, null));
        stubSaves();

        var item = service.createHotelOrder(customerId, new HotelOrderCreateRequest(quoteId, null, null, null, null)).items().get(0);

        assertThat(item.roomGuests()).isNotNull();
        assertThat(item.roomGuests().size()).isEqualTo(2);
        assertThat(item.roomGuests().get(0).get("adults").asInt()).isEqualTo(2);
        assertThat(item.roomGuests().get(1).get("childrenAges").get(1).asInt()).isEqualTo(12);
    }

    @Test
    void createHotelOrder_withoutRoomSplitFromTheHotel_storesNothing() {
        when(orderRepository.findByCustomerIdAndQuoteId(customerId, quoteId)).thenReturn(List.of());
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hold(), null));
        stubSaves();

        var item = service.createHotelOrder(customerId, new HotelOrderCreateRequest(quoteId, null, null, null, null)).items().get(0);

        assertThat(item.roomGuests()).isNull();
    }

    @Test
    void createHotelOrder_setsHotelIdFromHold_inItemAndResponse() {
        when(orderRepository.findByCustomerIdAndQuoteId(customerId, quoteId)).thenReturn(List.of());
        var h = hold();
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, h, null));
        stubSaves();

        var item = service.createHotelOrder(customerId, new HotelOrderCreateRequest(quoteId, null, null, null, null)).items().get(0);

        org.mockito.ArgumentCaptor<OrderItem> saved = org.mockito.ArgumentCaptor.forClass(OrderItem.class);
        verify(orderItemRepository).saveAndFlush(saved.capture());
        assertThat(saved.getValue().getHotelId()).isEqualTo(h.hotelId());
        assertThat(saved.getValue().getReturnBranchId()).isNull();
        assertThat(item.hotelId()).isEqualTo(h.hotelId());
        assertThat(item.pickupBranchId()).isNull();
        assertThat(item.returnBranchId()).isNull();
    }

    @Test
    void createCarOrder_setsBranchesFromHold_inItemAndResponse() {
        var pickup = UUID.randomUUID();
        var ret = UUID.randomUUID();
        var carHold = new com.waylo.packagebookingservice.client.CarHoldClient.HoldDto(UUID.randomUUID(), orgId, pickup, ret,
                "ECONOMY", "AUTOMATIC", "Fiat Egea", java.time.LocalDateTime.of(2026, 12, 1, 10, 0),
                java.time.LocalDateTime.of(2026, 12, 3, 10, 0), 2, "TRY", new BigDecimal("600.00"), BigDecimal.ZERO, 300,
                "HELD", Instant.parse("2026-12-01T10:00:00Z"));
        when(carHoldClient.hold(any())).thenReturn(new com.waylo.packagebookingservice.client.CarHoldClient.Envelope<>(true, carHold, null));
        stubSaves();

        var item = service.createCarOrder(customerId, new com.waylo.packagebookingservice.dto.CarOrderCreateRequest(pickup, ret,
                "ECONOMY", "AUTOMATIC", java.time.LocalDateTime.of(2026, 12, 1, 10, 0), java.time.LocalDateTime.of(2026, 12, 3, 10, 0),
                30, null)).items().get(0);

        org.mockito.ArgumentCaptor<OrderItem> saved = org.mockito.ArgumentCaptor.forClass(OrderItem.class);
        verify(orderItemRepository).saveAndFlush(saved.capture());
        assertThat(saved.getValue().getReturnBranchId()).isEqualTo(ret);
        assertThat(saved.getValue().getHotelId()).isNull();
        assertThat(item.pickupBranchId()).isEqualTo(pickup);
        assertThat(item.returnBranchId()).isEqualTo(ret);
        assertThat(item.hotelId()).isNull();
    }

    @Test
    void oldRowsWithoutRefs_showNullFields() {
        OrderItem old = new OrderItem();
        old.setVertical(OrderItemVertical.CAR);
        old.setProductRef(UUID.randomUUID());
        assertThat(old.getHotelId()).isNull();
        assertThat(old.getReturnBranchId()).isNull();
    }

    @Test
    void createHotelOrder_withoutGuestNames_leavesNamesNullButStoresCounts() {
        when(orderRepository.findByCustomerIdAndQuoteId(customerId, quoteId)).thenReturn(List.of());
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hold(), null));
        stubSaves();

        var item = service.createHotelOrder(customerId, new HotelOrderCreateRequest(quoteId, null, null, " ", null)).items().get(0);

        assertThat(item.guestFirstName()).isNull();
        assertThat(item.guestLastName()).isNull();
        assertThat(item.adults()).isEqualTo(2);
    }

    @Test
    void createHotelOrder_invalidGuestName_rejectedBeforeHold() {
        assertThatThrownBy(() -> service.createHotelOrder(customerId, new HotelOrderCreateRequest(quoteId, null, null, "Ali1", "Veli")))
                .isInstanceOf(com.waylo.packagebookingservice.exception.GuestNameInvalidException.class);
        assertThatThrownBy(() -> service.createHotelOrder(customerId, new HotelOrderCreateRequest(quoteId, null, null, "Ali", "a".repeat(81))))
                .isInstanceOf(com.waylo.packagebookingservice.exception.GuestNameInvalidException.class);
        verifyNoInteractions(hotelHoldClient);
    }

    @Test
    void createHotelOrder_requestRecordHasNoPriceFields() {
        assertThat(HotelOrderCreateRequest.class.getRecordComponents())
                .extracting(c -> c.getName()).containsExactlyInAnyOrder("quoteId", "notes", "promoCode", "guestFirstName", "guestLastName");
    }

    @Test
    void createHotelOrder_noIdentity_throws() {
        assertThatThrownBy(() -> service.createHotelOrder(null, new HotelOrderCreateRequest(quoteId, null, null, null, null)))
                .isInstanceOf(AuthenticationRequiredException.class);
        verifyNoInteractions(hotelHoldClient);
    }

    @Test
    void createHotelOrder_sameQuoteTwice_returnsExistingWithoutNewHold() {
        UUID orderId = UUID.randomUUID();
        Order existing = persistedOrder(orderId, customerId, OrderStatus.PENDING, 0L);
        when(orderRepository.findByCustomerIdAndQuoteId(customerId, quoteId)).thenReturn(List.of(existing));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of());

        OrderResponse r = service.createHotelOrder(customerId, new HotelOrderCreateRequest(quoteId, null, null, null, null));

        assertThat(r.id()).isEqualTo(orderId);
        verifyNoInteractions(hotelHoldClient);
        verify(orderRepository, never()).saveAndFlush(any());
    }

    @Test
    void createHotelOrder_hotelRejects_noOrderSaved() {
        when(orderRepository.findByCustomerIdAndQuoteId(customerId, quoteId)).thenReturn(List.of());
        when(hotelHoldClient.hold(any())).thenThrow(new HotelRejectedException(404, "NOT_FOUND", "no quote"));
        assertThatThrownBy(() -> service.createHotelOrder(customerId, new HotelOrderCreateRequest(quoteId, null, null, null, null)))
                .isInstanceOf(HotelRejectedException.class);

        doThrow(new HotelUnavailableException("down")).when(hotelHoldClient).hold(any());
        assertThatThrownBy(() -> service.createHotelOrder(customerId, new HotelOrderCreateRequest(quoteId, null, null, null, null)))
                .isInstanceOf(HotelUnavailableException.class);

        verify(orderRepository, never()).saveAndFlush(any());
        verify(orderRepository, never()).save(any());
    }

    @Test
    void createHotelOrder_saveFails_releasesHoldAndRethrows() {
        HotelHoldClient.HoldDto hold = hold();
        when(orderRepository.findByCustomerIdAndQuoteId(customerId, quoteId)).thenReturn(List.of());
        when(hotelHoldClient.hold(any())).thenReturn(new HotelHoldClient.Envelope<>(true, hold, null));
        when(orderRepository.saveAndFlush(any(Order.class))).thenThrow(new IllegalStateException("db down"));

        assertThatThrownBy(() -> service.createHotelOrder(customerId, new HotelOrderCreateRequest(quoteId, null, null, null, null)))
                .isInstanceOf(IllegalStateException.class).hasMessage("db down");
        verify(hotelHoldClient).release(hold.holdId());
    }

    @Test
    void create_genericEndpointRejectsHotelItems() {
        OrderItemCreateRequest hotel = new OrderItemCreateRequest(OrderItemVertical.HOTEL, null, UUID.randomUUID(),
                "x", new BigDecimal("0.01"), 1, "USD");
        OrderCreateRequest request = new OrderCreateRequest(customerId, "USD", null, null, List.of(hotel));
        assertThatThrownBy(() -> service.create(customerId, request))
                .isInstanceOf(BusinessRuleException.class)
                .extracting(ex -> ((BusinessRuleException) ex).getRuleCode())
                .isEqualTo("USE_QUOTE_ENDPOINT");
        verifyNoInteractions(orderRepository);
    }

    private OrderItem hotelItem(UUID orderId, UUID holdId) {
        OrderItem item = new OrderItem();
        item.setOrderId(orderId);
        item.setVertical(OrderItemVertical.HOTEL);
        item.setFulfillmentRef(holdId);
        item.setUnitAmount(BigDecimal.TEN);
        item.setQuantity(1);
        return item;
    }

    private static com.waylo.packagebookingservice.client.PaymentEscrowClient.CancellationDto dto(boolean cancellable, String outcome, String refund) {
        return new com.waylo.packagebookingservice.client.PaymentEscrowClient.CancellationDto(UUID.randomUUID(), outcome, cancellable,
                cancellable ? null : "ALREADY_RELEASED", new BigDecimal("100.00"), new BigDecimal(refund), BigDecimal.ZERO, BigDecimal.ZERO, "TRY", "HELD");
    }

    private static <T> com.waylo.packagebookingservice.client.PaymentEscrowClient.Envelope<T> env(T d) {
        return new com.waylo.packagebookingservice.client.PaymentEscrowClient.Envelope<>(true, d, null);
    }

    @Test
    void cancel_paidOrder_fullRefund_cancelsPerPolicySnapshotAndReleasesPromo() {
        UUID orderId = UUID.randomUUID();
        OrderItem item = hotelItem(orderId, UUID.randomUUID());
        item.setId(UUID.randomUUID());
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(persistedOrder(orderId, customerId, OrderStatus.CONFIRMED, 0L)));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item));
        when(hotelHoldClient.release(any())).thenThrow(new HotelRejectedException(422, "HOLD_INVALID_STATE", "confirmed"));
        when(paymentEscrowClient.preview(eq(item.getId()), any())).thenReturn(env(dto(true, "REFUND", "100.00")));
        when(paymentEscrowClient.cancel(eq(item.getId()), any())).thenReturn(env(dto(true, "REFUND", "100.00")));

        assertThat(service.cancel(customerId, orderId, null).status()).isEqualTo(OrderStatus.CANCELLED);
        assertThat(item.getCancelOutcome()).isEqualTo("REFUND");
        assertThat(item.getRefundAmount()).isEqualByComparingTo("100.00");
        verify(pricingClient).release(orderId);
    }

    @Test
    void cancel_paidOrder_noRefund_keepsPromoConsumed() {
        UUID orderId = UUID.randomUUID();
        OrderItem item = hotelItem(orderId, UUID.randomUUID());
        item.setId(UUID.randomUUID());
        item.setCancellationPolicy("NON_REFUNDABLE");
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(persistedOrder(orderId, customerId, OrderStatus.CONFIRMED, 0L)));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item));
        when(hotelHoldClient.release(any())).thenThrow(new HotelRejectedException(422, "HOLD_INVALID_STATE", "confirmed"));
        when(paymentEscrowClient.preview(eq(item.getId()), any())).thenReturn(env(dto(true, "NO_REFUND", "0")));
        when(paymentEscrowClient.cancel(argThat(id -> id.equals(item.getId())), argThat(p -> "NON_REFUNDABLE".equals(p.policy()))))
                .thenReturn(env(dto(true, "NO_REFUND", "0")));

        assertThat(service.cancel(customerId, orderId, null).status()).isEqualTo(OrderStatus.CANCELLED);
        assertThat(item.getCancelOutcome()).isEqualTo("NO_REFUND");
        verify(pricingClient, never()).release(any());
    }

    @Test
    void cancel_paidOrder_alreadyUsed_rejectedBeforeAnyMoneyMovesAndOrderUnchanged() {
        UUID orderId = UUID.randomUUID();
        OrderItem item = hotelItem(orderId, UUID.randomUUID());
        item.setId(UUID.randomUUID());
        Order order = persistedOrder(orderId, customerId, OrderStatus.CONFIRMED, 0L);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item));
        when(paymentEscrowClient.preview(eq(item.getId()), any())).thenReturn(env(dto(false, "NO_REFUND", "0")));

        assertThatThrownBy(() -> service.cancel(customerId, orderId, null)).isInstanceOf(BusinessRuleException.class);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.CONFIRMED);
        verify(paymentEscrowClient, never()).cancel(any(), any());
        verify(hotelHoldClient, never()).release(any());
    }

    @Test
    void preview_sumsRefundsOfPolicyOutcomes_andIsReadOnly() {
        UUID orderId = UUID.randomUUID();
        OrderItem item = hotelItem(orderId, UUID.randomUUID());
        item.setId(UUID.randomUUID());
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(persistedOrder(orderId, customerId, OrderStatus.CONFIRMED, 0L)));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item));
        when(paymentEscrowClient.preview(eq(item.getId()), any())).thenReturn(env(dto(true, "REFUND", "100.00")));

        var p = service.cancellationPreview(customerId, orderId);
        assertThat(p.cancellable()).isTrue();
        assertThat(p.totalRefund()).isEqualByComparingTo("100.00");
        assertThat(p.items().get(0).outcome()).isEqualTo("REFUND");
        verify(paymentEscrowClient, never()).cancel(any(), any());
    }

    @Test
    void preview_pendingOrder_nothingToRefund() {
        UUID orderId = UUID.randomUUID();
        OrderItem item = hotelItem(orderId, UUID.randomUUID());
        item.setId(UUID.randomUUID());
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(persistedOrder(orderId, customerId, OrderStatus.PENDING, 0L)));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item));
        var p = service.cancellationPreview(customerId, orderId);
        assertThat(p.cancellable()).isTrue();
        assertThat(p.totalRefund()).isEqualByComparingTo("0");
        verifyNoInteractions(paymentEscrowClient);
    }

    @Test
    void preview_otherCustomer_denied() {
        UUID orderId = UUID.randomUUID();
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(persistedOrder(orderId, UUID.randomUUID(), OrderStatus.CONFIRMED, 0L)));
        assertThatThrownBy(() -> service.cancellationPreview(customerId, orderId)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void cancel_pendingOrder_doesNotCallPayment() {
        UUID orderId = UUID.randomUUID();
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(persistedOrder(orderId, customerId, OrderStatus.PENDING, 0L)));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of());
        service.cancel(customerId, orderId, null);
        verifyNoInteractions(paymentEscrowClient);
    }

    @Test
    void markPaid_confirmsHoldAndSetsConfirmed_andIsIdempotent() {
        UUID orderId = UUID.randomUUID();
        UUID holdId = UUID.randomUUID();
        OrderItem item = hotelItem(orderId, holdId);
        Order order = persistedOrder(orderId, customerId, OrderStatus.PENDING, 0L);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item));

        assertThat(service.markPaid(orderId).status()).isEqualTo("CONFIRMED");
        verify(hotelHoldClient).confirm(holdId);
        service.markPaid(orderId);
        verify(hotelHoldClient, times(1)).confirm(holdId);
    }

    @Test
    void markPaid_holdRejected_orderStaysPending() {
        UUID orderId = UUID.randomUUID();
        UUID holdId = UUID.randomUUID();
        Order order = persistedOrder(orderId, customerId, OrderStatus.PENDING, 0L);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(hotelItem(orderId, holdId)));
        when(hotelHoldClient.confirm(holdId)).thenThrow(new HotelRejectedException(422, "HOLD_EXPIRED", "expired"));

        assertThatThrownBy(() -> service.markPaid(orderId)).isInstanceOf(HotelRejectedException.class);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.PENDING);
    }

    @Test
    void markPaid_cancelledOrder_422() {
        UUID orderId = UUID.randomUUID();
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(persistedOrder(orderId, customerId, OrderStatus.CANCELLED, 0L)));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of());
        assertThatThrownBy(() -> service.markPaid(orderId)).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void getInternal_exposesAuthoritativeItemAmounts() {
        UUID orderId = UUID.randomUUID();
        OrderItem item = hotelItem(orderId, UUID.randomUUID());
        item.setCurrency("USD");
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(persistedOrder(orderId, customerId, OrderStatus.PENDING, 0L)));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item));
        var r = service.getInternal(orderId);
        assertThat(r.items()).hasSize(1);
        assertThat(r.items().get(0).vertical()).isEqualTo("HOTEL");
        assertThat(r.items().get(0).amount()).isEqualByComparingTo("10");
    }

    @Test
    void cancel_hotelOrder_releasesHold() {
        UUID orderId = UUID.randomUUID();
        UUID holdId = UUID.randomUUID();
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(persistedOrder(orderId, customerId, OrderStatus.PENDING, 0L)));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(hotelItem(orderId, holdId)));

        assertThat(service.cancel(customerId, orderId, null).status()).isEqualTo(OrderStatus.CANCELLED);
        verify(hotelHoldClient).release(holdId);
    }

    @Test
    void cancel_hotelOrder_holdAlreadyGone_stillCancels() {
        UUID orderId = UUID.randomUUID();
        UUID holdId = UUID.randomUUID();
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(persistedOrder(orderId, customerId, OrderStatus.PENDING, 0L)));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(hotelItem(orderId, holdId)));
        when(hotelHoldClient.release(holdId)).thenThrow(new HotelRejectedException(422, "HOLD_INVALID_STATE", "confirmed"));

        assertThat(service.cancel(customerId, orderId, null).status()).isEqualTo(OrderStatus.CANCELLED);
    }

    @Test
    void cancel_hotelOrder_hotelDown_orderUnchanged() {
        UUID orderId = UUID.randomUUID();
        UUID holdId = UUID.randomUUID();
        Order order = persistedOrder(orderId, customerId, OrderStatus.PENDING, 0L);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(hotelItem(orderId, holdId)));
        when(hotelHoldClient.release(holdId)).thenThrow(new HotelUnavailableException("down"));

        assertThatThrownBy(() -> service.cancel(customerId, orderId, null)).isInstanceOf(HotelUnavailableException.class);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.PENDING);
        verify(orderRepository, never()).saveAndFlush(any());
    }

    @Test
    void markPaid_createsVouchers() {
        UUID orderId = UUID.randomUUID();
        Order o = persistedOrder(orderId, customerId, OrderStatus.PENDING, 0);
        when(orderRepository.findById(orderId)).thenReturn(java.util.Optional.of(o));
        when(orderRepository.saveAndFlush(o)).thenReturn(o);
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of());
        service.markPaid(orderId);
        verify(voucherService).createForItems(List.of());
    }

    @Test
    void getVouchers_ownerOnly() {
        UUID orderId = UUID.randomUUID();
        Order o = persistedOrder(orderId, customerId, OrderStatus.CONFIRMED, 0);
        when(orderRepository.findById(orderId)).thenReturn(java.util.Optional.of(o));
        assertThatThrownBy(() -> service.getVouchers(UUID.randomUUID(), orderId))
                .isInstanceOf(com.waylo.packagebookingservice.exception.AccessDeniedException.class);
        verifyNoInteractions(voucherService);
        service.getVouchers(customerId, orderId);
        verify(voucherService).listForOrder(orderId);
    }

    @Test
    void findAffectedFlightItems_usesUtcDayWindow() {
        service.findAffectedFlightItems("WY123", java.time.LocalDate.of(2026, 11, 5));

        verify(orderItemRepository).findConfirmedFlightItems("WY123",
                java.time.Instant.parse("2026-11-05T00:00:00Z"), java.time.Instant.parse("2026-11-06T00:00:00Z"));
    }

    @Test
    void busDescription_namesTheBoardingTerminalAfterTheTime() {
        var hold = busHold(UUID.randomUUID());
        assertThat(OrderServiceImpl.busDescription(hold))
                .isEqualTo("Istanbul - Ankara, 02.02.2027 22:00, biniş Esenler, koltuk 5, 6");
    }

    @Test
    void busDescription_omitsTheTerminalWhenTheNameIsMissingOrBlank() {
        var h = busHold(UUID.randomUUID());
        for (String name : new String[] {null, "", "  "}) {
            var hold = new com.waylo.packagebookingservice.client.BusHoldClient.HoldDto(h.holdId(), h.organizationId(), h.tripId(),
                    h.fromSeq(), h.toSeq(), h.fromTerminalId(), h.toTerminalId(), h.fromCity(), h.toCity(), name,
                    h.toTerminalName(), h.companyName(), h.boardingAt(), h.arrivalAt(), h.seatNos(), h.currency(),
                    h.totalAmount(), h.status(), h.expiresAt());
            assertThat(OrderServiceImpl.busDescription(hold)).isEqualTo("Istanbul - Ankara, 02.02.2027 22:00, koltuk 5, 6");
        }
    }

    @Test
    void findAffectedFlightItems_noDate_unbounded() {
        service.findAffectedFlightItems("WY123", null);

        verify(orderItemRepository).findConfirmedFlightItems("WY123", java.time.Instant.EPOCH,
                java.time.Instant.parse("9999-01-01T00:00:00Z"));
    }

    @Test
    void flightDescriptionHasSeatOnlyWhenPresent() {
        var h = flightHold(UUID.randomUUID());
        assertThat(OrderServiceImpl.flightDescription(h)).contains("TK100 IST-ESB").contains(", koltuk 12A");
        var noSeat = new com.waylo.packagebookingservice.client.FlightHoldClient.HoldDto(h.holdId(), "DUFFEL", "ZZ6075", "Duffel Airways", "IST", "LHR",
                h.departureTime(), h.arrivalTime(), "ECONOMY", null, "Ali", "Yilmaz",
                "TRY", new BigDecimal("150.00"), BigDecimal.ZERO, "HELD", Instant.now().plusSeconds(900), null, null,
                "TCKN", TCKN, null);
        assertThat(OrderServiceImpl.flightDescription(noSeat)).startsWith("ZZ6075 IST-LHR").doesNotContain("koltuk").doesNotContain("null");
    }

    @Test
    void flightDescriptionUsesTheHourOfTheDepartureAirport() {
        // i6 live 01.01: Köln 03:05 (02:05 UTC) was written as the Turkish 05:05 in the order title
        tools.jackson.databind.JsonNode segs = new tools.jackson.databind.ObjectMapper().readTree(
                "[{\"departureLocal\":\"2027-02-05T03:05:00\",\"departureZone\":\"Europe/Berlin\"}]");
        var h = new com.waylo.packagebookingservice.client.FlightHoldClient.HoldDto(UUID.randomUUID(), "DUFFEL", "ZZ1421", "Duffel Airways", "CGN", "AYT",
                Instant.parse("2027-02-05T02:05:00Z"), Instant.parse("2027-02-05T05:54:00Z"), "ECONOMY", null, "Ali", "Yilmaz",
                "TRY", new BigDecimal("150.00"), BigDecimal.ZERO, "HELD", Instant.now().plusSeconds(900), null, null,
                null, null, null, "USD", BigDecimal.ONE, BigDecimal.ONE, true, segs, null, true, null, null, null, null);
        assertThat(OrderServiceImpl.flightDescription(h)).isEqualTo("ZZ1421 CGN-AYT, 05.02.2027 03:05");
    }

    // --- SEAT-MAP-CONTRACT.md 6.3: Duffel seats ---

    private static final List<com.waylo.packagebookingservice.dto.SeatChoice> SEAT_12A =
            List.of(new com.waylo.packagebookingservice.dto.SeatChoice(0, "12A"));

    private com.waylo.packagebookingservice.dto.FlightOrderCreateRequest duffelRequest(
            List<com.waylo.packagebookingservice.dto.SeatChoice> seats) {
        return new com.waylo.packagebookingservice.dto.FlightOrderCreateRequest("DFL.offer.sig", null, "Ali", "Yilmaz",
                null, null, null, null, "MALE", LocalDate.of(1990, 1, 2), "ali@example.com", "+905321234567", null, null,
                null, seats);
    }

    @Test
    void createFlight_internalOfferWithSeatsIsSeatsNotSupported() {
        var r = new com.waylo.packagebookingservice.dto.FlightOrderCreateRequest("offer", null, "Ali", "Yilmaz", null,
                "TCKN", TCKN, null, null, null, null, null, null, null, null, SEAT_12A);
        assertThatThrownBy(() -> service.createFlightOrder(customerId, r))
                .isInstanceOf(com.waylo.packagebookingservice.exception.BusinessRuleException.class)
                .hasMessage("Bu uçuşta koltuk haritasından koltuk seçimi yapılamaz.")
                .extracting(e -> ((com.waylo.packagebookingservice.exception.BusinessRuleException) e).getRuleCode())
                .isEqualTo("SEATS_NOT_SUPPORTED");
        verifyNoInteractions(flightHoldClient);
    }

    @Test
    void createFlight_duffelSeatsArePassedToTheHoldAndKeyTheIdempotency() {
        UUID holdId = UUID.randomUUID();
        var hold = new com.waylo.packagebookingservice.client.FlightHoldClient.HoldDto(holdId, "DUFFEL", "ZZ1234",
                "Duffel Airways", "IST", "AMS", Instant.parse("2026-12-22T05:00:00Z"), Instant.parse("2026-12-22T09:35:00Z"),
                "ECONOMY", "12A", "ALI", "YILMAZ", "TRY", new BigDecimal("6503.37"), BigDecimal.ZERO, "HELD",
                Instant.now().plusSeconds(900), null, null, null, null, null, "USD", new BigDecimal("127.40"),
                new BigDecimal("51.0468"), true, null, null, true, null, new BigDecimal("1276.17"), false, null);
        when(flightHoldClient.hold(any())).thenReturn(new com.waylo.packagebookingservice.client.FlightHoldClient.Envelope<>(true, hold, null));
        when(orderItemRepository.findByFulfillmentRef(holdId)).thenReturn(List.of());
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.saveAndFlush(any(OrderItem.class))).thenAnswer(inv -> inv.getArgument(0));

        OrderResponse response = service.createFlightOrder(customerId, duffelRequest(SEAT_12A));
        service.createFlightOrder(customerId, duffelRequest(null));

        ArgumentCaptor<com.waylo.packagebookingservice.client.FlightHoldClient.HoldRequest> req =
                ArgumentCaptor.forClass(com.waylo.packagebookingservice.client.FlightHoldClient.HoldRequest.class);
        verify(flightHoldClient, times(2)).hold(req.capture());
        assertThat(req.getAllValues().get(0).seats()).isEqualTo(SEAT_12A);
        assertThat(req.getAllValues().get(1).seats()).isNull();
        assertThat(req.getAllValues().get(0).idempotencyKey()).isNotEqualTo(req.getAllValues().get(1).idempotencyKey());
        assertThat(response.totalAmount()).isEqualByComparingTo("6503.37");
        assertThat(response.items().get(0).flight().seatNumber()).isEqualTo("12A");
    }

    @Test
    void createPackage_internalFlightWithSeatsIsSeatsNotSupported() {
        var item = new com.waylo.packagebookingservice.dto.PackageOrderCreateRequest.Item(OrderItemVertical.FLIGHT, null, null,
                null, null, null, null, null, null, "offer", null, "Ali", "Yilmaz", "TCKN", TCKN, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null, SEAT_12A);
        var request = new com.waylo.packagebookingservice.dto.PackageOrderCreateRequest(List.of(item), null, null);
        assertThatThrownBy(() -> service.createPackageOrder(customerId, request))
                .isInstanceOf(com.waylo.packagebookingservice.exception.PackageItemFailedException.class)
                .hasCauseInstanceOf(com.waylo.packagebookingservice.exception.BusinessRuleException.class)
                .hasMessageContaining("koltuk haritasından");
        verifyNoInteractions(flightHoldClient);
    }

    @Test
    void seatCustomerRefundIsTheSeatsShareOfTheChargedAmountRoundedDown() {
        OrderItem i = new OrderItem();
        i.setQuantity(1);
        i.setUnitAmount(BigDecimal.ONE);
        assertThat(OrderServiceImpl.seatCustomerRefund(i)).isNull();
        i.setSeatRefundAmount(new BigDecimal("1276.17"));
        i.setGrossAmount(new BigDecimal("6503.37"));
        i.setQuantity(1);
        i.setUnitAmount(new BigDecimal("6503.37"));
        assertThat(OrderServiceImpl.seatCustomerRefund(i)).isEqualByComparingTo("1276.17");
        i.setUnitAmount(new BigDecimal("6000.00")); // 503.37 discount: 1276.17 x 6000 / 6503.37 = 1177.39...
        assertThat(OrderServiceImpl.seatCustomerRefund(i)).isEqualByComparingTo("1177.39");
    }

    // --- DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3: passengers and bags pass through to the hold ---

    private com.waylo.packagebookingservice.client.FlightHoldClient.HoldDto twoAdultHold(UUID holdId) {
        return new com.waylo.packagebookingservice.client.FlightHoldClient.HoldDto(holdId, "DUFFEL", "ZZ1234",
                "Duffel Airways", "IST", "LHR", Instant.parse("2026-12-22T05:00:00Z"), Instant.parse("2026-12-22T09:35:00Z"),
                "BUSINESS", "2A · 2C", "ALI", "YILMAZ", "TRY", new BigDecimal("13772.43"), BigDecimal.ZERO, "HELD",
                Instant.now().plusSeconds(3600), null, null, null, null, null, "USD", new BigDecimal("269.80"),
                new BigDecimal("51.0468"), true, null, null, true, null, new BigDecimal("1786.64"), false, null,
                null, null, new BigDecimal("1531.41"), 2, null);
    }

    @Test
    void createFlight_duffelPassengersAndBagsGoToOneHold() {
        UUID holdId = UUID.randomUUID();
        when(flightHoldClient.hold(any())).thenReturn(new com.waylo.packagebookingservice.client.FlightHoldClient.Envelope<>(
                true, twoAdultHold(holdId), null));
        when(orderItemRepository.findByFulfillmentRef(holdId)).thenReturn(List.of());
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.saveAndFlush(any(OrderItem.class))).thenAnswer(inv -> inv.getArgument(0));
        var passengers = List.of(
                new com.waylo.packagebookingservice.dto.DuffelPassenger("Ali", "Yilmaz", "MR", "MALE",
                        LocalDate.of(1990, 1, 2), "TR", "ali@example.com", "+905321234567", null, null, null),
                new com.waylo.packagebookingservice.dto.DuffelPassenger("Ayşe", "Yilmaz", "MRS", "FEMALE",
                        LocalDate.of(1992, 3, 4), "TR", null, null, null, null, null));
        var bags = List.of(new com.waylo.packagebookingservice.dto.BagChoice("ase_1", 1));
        var seats = List.of(new com.waylo.packagebookingservice.dto.SeatChoice(0, "2A", 0),
                new com.waylo.packagebookingservice.dto.SeatChoice(0, "2C", 1));
        var r = new com.waylo.packagebookingservice.dto.FlightOrderCreateRequest("DFL.offer.sig", null, "Ali", "Yilmaz",
                null, null, null, null, "MALE", LocalDate.of(1990, 1, 2), "ali@example.com", "+905321234567", null, null,
                null, seats, passengers, bags);

        OrderResponse response = service.createFlightOrder(customerId, r);

        ArgumentCaptor<com.waylo.packagebookingservice.client.FlightHoldClient.HoldRequest> req =
                ArgumentCaptor.forClass(com.waylo.packagebookingservice.client.FlightHoldClient.HoldRequest.class);
        verify(flightHoldClient).hold(req.capture());
        assertThat(req.getValue().passengers()).isEqualTo(passengers);
        assertThat(req.getValue().bags()).isEqualTo(bags);
        assertThat(req.getValue().seats()).isEqualTo(seats);
        assertThat(req.getValue().passengerEmail()).isEqualTo("ali@example.com");
        assertThat(response.items()).hasSize(1);
        assertThat(response.items().get(0).flight().seatNumber()).isEqualTo("2A · 2C");
    }

    @Test
    void createFlight_internalOfferWithBagsIsExtrasNotAvailable() {
        var r = new com.waylo.packagebookingservice.dto.FlightOrderCreateRequest("offer", null, "Ali", "Yilmaz", null,
                "TCKN", TCKN, null, null, null, null, null, null, null, null, null, null,
                List.of(new com.waylo.packagebookingservice.dto.BagChoice("ase_1", 1)));
        assertThatThrownBy(() -> service.createFlightOrder(customerId, r))
                .isInstanceOf(com.waylo.packagebookingservice.exception.BusinessRuleException.class)
                .extracting(e -> ((com.waylo.packagebookingservice.exception.BusinessRuleException) e).getRuleCode())
                .isEqualTo("EXTRAS_NOT_AVAILABLE");
        verifyNoInteractions(flightHoldClient);
    }

    @Test
    void createPackage_duffelFlightPassengersAreOneHoldAndOneItem() {
        UUID holdId = UUID.randomUUID();
        when(flightHoldClient.hold(any())).thenReturn(new com.waylo.packagebookingservice.client.FlightHoldClient.Envelope<>(
                true, twoAdultHold(holdId), null));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(orderItemRepository.saveAndFlush(any(OrderItem.class))).thenAnswer(inv -> inv.getArgument(0));
        var p1 = new com.waylo.packagebookingservice.dto.FlightPassenger("Ali", "Yilmaz", null, null, null, null, "MR",
                "MALE", LocalDate.of(1990, 1, 2), "ali@example.com", "+905321234567", null, null, null);
        var p2 = new com.waylo.packagebookingservice.dto.FlightPassenger("Ayşe", "Yilmaz", null, null, null, null, "MRS",
                "FEMALE", LocalDate.of(1992, 3, 4), null, null, null, null, null);
        var item = new com.waylo.packagebookingservice.dto.PackageOrderCreateRequest.Item(OrderItemVertical.FLIGHT, null, null,
                null, null, null, null, null, null, "DFL.offer.sig", null, null, null, null, null, null, null, null, null,
                null, null, null, List.of(p1, p2), null, null, null, null, null, null, null, null, null, null,
                List.of(new com.waylo.packagebookingservice.dto.SeatChoice(0, "2A", 0)),
                List.of(new com.waylo.packagebookingservice.dto.BagChoice("ase_1", 2)));
        var request = new com.waylo.packagebookingservice.dto.PackageOrderCreateRequest(List.of(item), null, null);

        OrderResponse response = service.createPackageOrder(customerId, request);

        ArgumentCaptor<com.waylo.packagebookingservice.client.FlightHoldClient.HoldRequest> req =
                ArgumentCaptor.forClass(com.waylo.packagebookingservice.client.FlightHoldClient.HoldRequest.class);
        verify(flightHoldClient, times(1)).hold(req.capture());
        assertThat(req.getValue().passengers()).hasSize(2);
        assertThat(req.getValue().passengers().get(1).firstName()).isEqualTo("Ayşe");
        assertThat(req.getValue().passengerFirstName()).isEqualTo("Ali");
        assertThat(req.getValue().passengerEmail()).isEqualTo("ali@example.com");
        assertThat(req.getValue().bags()).hasSize(1);
        assertThat(response.items()).hasSize(1);
    }

    @Test
    void duffelPassengersJsonGroupsSeatsAndBagsPerPassenger() {
        var m = tools.jackson.databind.json.JsonMapper.builder().build();
        var passengers = m.readTree("[{\"index\":0,\"firstName\":\"ALI\",\"lastName\":\"YILMAZ\"},"
                + "{\"index\":1,\"firstName\":\"AYSE\",\"lastName\":\"YILMAZ\"}]");
        var seats = m.readTree("[{\"segmentIndex\":0,\"designator\":\"2A\",\"passengerIndex\":0},"
                + "{\"segmentIndex\":0,\"designator\":\"2C\",\"passengerIndex\":1}]");
        var bags = m.readTree("[{\"id\":\"ase_1\",\"passengerIndex\":1,\"kind\":\"CHECKED\",\"maxWeightKg\":23,"
                + "\"quantity\":2,\"price\":1531.41}]");
        var hold = new com.waylo.packagebookingservice.client.FlightHoldClient.HoldDto(UUID.randomUUID(), "DUFFEL", "ZZ1234",
                "Duffel Airways", "IST", "LHR", Instant.parse("2026-12-22T05:00:00Z"), Instant.parse("2026-12-22T09:35:00Z"),
                "BUSINESS", "2A · 2C", "ALI", "YILMAZ", "TRY", new BigDecimal("13772.43"), BigDecimal.ZERO, "HELD",
                Instant.now().plusSeconds(3600), null, null, null, null, null, "USD", new BigDecimal("269.80"),
                new BigDecimal("51.0468"), true, null, null, true, seats, new BigDecimal("1786.64"), false, null,
                passengers, bags, new BigDecimal("3062.82"), 2, null);
        var json = m.readTree(OrderServiceImpl.duffelPassengersJson(hold));
        assertThat(json.size()).isEqualTo(2);
        assertThat(json.path(0).path("seats").path(0).asString()).isEqualTo("2A");
        assertThat(json.path(0).path("bags").size()).isZero();
        assertThat(json.path(1).path("firstName").asString()).isEqualTo("AYSE");
        assertThat(json.path(1).path("seats").path(0).asString()).isEqualTo("2C");
        assertThat(json.path(1).path("bags").path(0).path("kind").asString()).isEqualTo("CHECKED");
        assertThat(json.path(1).path("bags").path(0).path("maxWeightKg").asInt()).isEqualTo(23);
        assertThat(json.path(1).path("bags").path(0).path("quantity").asInt()).isEqualTo(2);
        // INTERNAL and older holds: null
        assertThat(OrderServiceImpl.duffelPassengersJson(twoAdultHold(UUID.randomUUID()))).isNull();
    }
}
