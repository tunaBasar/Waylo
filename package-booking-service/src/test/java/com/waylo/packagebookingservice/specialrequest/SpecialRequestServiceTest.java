package com.waylo.packagebookingservice.specialrequest;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.event.OrderPaidEvent;
import com.waylo.packagebookingservice.event.OutboxWriter;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SpecialRequestServiceTest {

    private final SpecialRequestRepository repo = mock(SpecialRequestRepository.class);
    private final OrderRepository orders = mock(OrderRepository.class);
    private final OrderItemRepository items = mock(OrderItemRepository.class);
    private final AuthAccessClient auth = mock(AuthAccessClient.class);
    private final OutboxWriter outbox = mock(OutboxWriter.class);
    private final GuestNameChangeRepository changes = mock(GuestNameChangeRepository.class);
    private final SpecialRequestService service = new SpecialRequestService(repo, orders, items, auth, outbox, changes);

    private final UUID customer = UUID.randomUUID();
    private final UUID org = UUID.randomUUID();
    private final Order order = new Order();
    private final OrderItem item = new OrderItem();

    @BeforeEach
    void setUp() {
        order.setId(UUID.randomUUID());
        order.setCustomerId(customer);
        order.setStatus(OrderStatus.PENDING);
        item.setId(UUID.randomUUID());
        item.setOrderId(order.getId());
        item.setVertical(OrderItemVertical.HOTEL);
        item.setSupplierOrganizationId(org);
        item.setAdults(2);
        item.setDescription("Deniz Otel, Standart oda");
        when(orders.findById(order.getId())).thenReturn(Optional.of(order));
        when(items.findById(item.getId())).thenReturn(Optional.of(item));
        when(repo.findById(item.getId())).thenReturn(Optional.empty());
        when(repo.save(any())).thenAnswer(a -> a.getArgument(0));
    }

    @Test
    void dateChangeCarriesTextAndNamesToThePendingNewItem() {
        SpecialRequest old = new SpecialRequest();
        old.orderItemId = UUID.randomUUID();
        old.customerId = customer;
        old.text = "Bebek yatağı rica ediyoruz.";
        old.guestNamesJson = "[[\"Ayşe Yılmaz\"]]";
        old.status = SpecialRequest.Status.OPEN;
        when(repo.findById(old.orderItemId)).thenReturn(Optional.of(old));
        service.carryOver(old.orderItemId, item, OrderStatus.PENDING);
        ArgumentCaptor<SpecialRequest> saved = ArgumentCaptor.forClass(SpecialRequest.class);
        verify(repo).save(saved.capture());
        assertThat(saved.getValue().orderItemId).isEqualTo(item.getId());
        assertThat(saved.getValue().text).isEqualTo("Bebek yatağı rica ediyoruz.");
        assertThat(saved.getValue().guestNamesJson).contains("Ayşe Yılmaz");
        assertThat(saved.getValue().status).isEqualTo(SpecialRequest.Status.OPEN);
    }

    @Test
    void dateChangeDoesNotOverwriteOrCopyIntoAPaidOrder() {
        SpecialRequest old = new SpecialRequest();
        old.orderItemId = UUID.randomUUID();
        old.text = "Sessiz oda";
        when(repo.findById(old.orderItemId)).thenReturn(Optional.of(old));
        service.carryOver(old.orderItemId, item, OrderStatus.CONFIRMED);
        when(repo.existsById(item.getId())).thenReturn(true);
        service.carryOver(old.orderItemId, item, OrderStatus.PENDING);
        verify(repo, never()).save(any());
    }

    @Test
    void cancelledItemWaitsForNoAnswer() {
        SpecialRequest r = new SpecialRequest();
        r.orderItemId = item.getId();
        r.text = "Bebek yatağı";
        r.status = SpecialRequest.Status.OPEN;
        item.setCancelledAt(java.time.Instant.now());
        assertThat(SpecialRequestService.view(r, item, false).status()).isNull();
        assertThat(SpecialRequestService.view(r, item, true).text()).isEqualTo("Bebek yatağı");
    }

    @Test
    void customerWritesTextAndSpouseNameWhilePending() {
        var v = service.write(customer, order.getId(), item.getId(),
                new SpecialRequestService.WriteRequest("Bebek yatağı rica ediyoruz.", List.of(List.of("Ayşe Yılmaz"))));
        assertThat(v.text()).isEqualTo("Bebek yatağı rica ediyoruz.");
        assertThat(v.status()).isEqualTo("OPEN");
        assertThat(v.guestNames()).containsExactly(List.of("Ayşe Yılmaz"));
        ArgumentCaptor<SpecialRequest> saved = ArgumentCaptor.forClass(SpecialRequest.class);
        verify(repo).save(saved.capture());
        assertThat(saved.getValue().supplierOrganizationId).isEqualTo(org);
        assertThat(saved.getValue().toString()).doesNotContain("Bebek");
    }

    @Test
    void namesOnlyHaveNoOpenStatus() {
        var v = service.write(customer, order.getId(), item.getId(),
                new SpecialRequestService.WriteRequest(" ", List.of(List.of("Ayşe Yılmaz"))));
        assertThat(v.status()).isNull();
    }

    @Test
    void tooManyNamesForTwoAdults() {
        assertThatThrownBy(() -> service.write(customer, order.getId(), item.getId(),
                new SpecialRequestService.WriteRequest(null, List.of(List.of("Ayşe Yılmaz", "Can Yılmaz")))))
                .isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void closedAfterPaymentAndOnlyOwner() {
        assertThatThrownBy(() -> service.write(UUID.randomUUID(), order.getId(), item.getId(),
                new SpecialRequestService.WriteRequest("x y", null))).isInstanceOf(ResourceNotFoundException.class);
        order.setStatus(OrderStatus.CONFIRMED);
        item.setVertical(OrderItemVertical.CAR);
        assertThatThrownBy(() -> service.write(customer, order.getId(), item.getId(),
                new SpecialRequestService.WriteRequest("x y", null)))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("until the order is paid");
    }

    @Test
    void flightItemsAreRefused() {
        item.setVertical(OrderItemVertical.FLIGHT);
        assertThatThrownBy(() -> service.write(customer, order.getId(), item.getId(),
                new SpecialRequestService.WriteRequest("Tekerlekli sandalye", null)))
                .isInstanceOf(BusinessRuleException.class)
                .satisfies(e -> assertThat(((BusinessRuleException) e).getRuleCode()).isEqualTo("SPECIAL_REQUEST_NOT_SUPPORTED"));
    }

    @Test
    void emptyWriteDeletesAndEditLimitHolds() {
        SpecialRequest row = row(SpecialRequest.Status.OPEN);
        when(repo.findById(item.getId())).thenReturn(Optional.of(row));
        assertThat(service.write(customer, order.getId(), item.getId(), new SpecialRequestService.WriteRequest("", null))).isNull();
        verify(repo).delete(row);
        row.editCount = SpecialRequestRules.MAX_EDITS;
        assertThatThrownBy(() -> service.write(customer, order.getId(), item.getId(),
                new SpecialRequestService.WriteRequest("Sessiz oda", null)))
                .satisfies(e -> assertThat(((BusinessRuleException) e).getRuleCode()).isEqualTo("SPECIAL_REQUEST_LIMIT"));
    }

    @Test
    void companyAnswersOnceAndCustomerEventCarriesNoRequestText() {
        order.setStatus(OrderStatus.CONFIRMED);
        SpecialRequest row = row(SpecialRequest.Status.OPEN);
        when(repo.findById(item.getId())).thenReturn(Optional.of(row));
        when(auth.check(any(), eq(org), eq("RESERVATION_REDEEM"))).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        var v = service.answer(UUID.randomUUID(), org, item.getId(), new SpecialRequestService.AnswerRequest("ACCEPTED", "Yatak odada olacak."));
        assertThat(v.status()).isEqualTo("ACCEPTED");
        ArgumentCaptor<Object> ev = ArgumentCaptor.forClass(Object.class);
        verify(outbox).write(anyString(), anyString(), eq("partner-events"), anyString(), ev.capture());
        SpecialRequestAnsweredEvent e = (SpecialRequestAnsweredEvent) ev.getValue();
        assertThat(e.getUserId()).isEqualTo(customer);
        assertThat(e.getReason()).isEqualTo("Yatak odada olacak.");
        assertThat(e.getSubjectName()).doesNotContain("Bebek");
        assertThatThrownBy(() -> service.answer(UUID.randomUUID(), org, item.getId(), new SpecialRequestService.AnswerRequest("DECLINED", null)))
                .satisfies(x -> assertThat(((BusinessRuleException) x).getRuleCode()).isEqualTo("SPECIAL_REQUEST_NOT_OPEN"));
    }

    @Test
    void answerNeedsPermissionAndValidDecision() {
        order.setStatus(OrderStatus.CONFIRMED);
        when(repo.findById(item.getId())).thenReturn(Optional.of(row(SpecialRequest.Status.OPEN)));
        when(auth.check(any(), eq(org), anyString())).thenReturn(new AuthAccessClient.AccessDecision(false, List.of()));
        assertThatThrownBy(() -> service.answer(UUID.randomUUID(), org, item.getId(), new SpecialRequestService.AnswerRequest("ACCEPTED", null)))
                .isInstanceOf(AccessDeniedException.class);
        when(auth.check(any(), eq(org), anyString())).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        assertThatThrownBy(() -> service.answer(UUID.randomUUID(), org, item.getId(), new SpecialRequestService.AnswerRequest("MAYBE", null)))
                .isInstanceOf(BusinessRuleException.class);
        verify(outbox, never()).write(anyString(), anyString(), anyString(), anyString(), any());
    }

    @Test
    void paidHotelNamesChangeUntilCheckInIsLoggedAndToldToTheHotel() {
        order.setStatus(OrderStatus.CONFIRMED);
        item.setCheckIn(java.time.LocalDate.now().plusDays(3));
        item.setPassengerFirstName("Ayşe");
        item.setPassengerLastName("Yılmaz");
        item.setRoomGuestsJson("[{\"adults\":1},{\"adults\":1},{\"adults\":1}]");
        var v = service.write(customer, order.getId(), item.getId(), new SpecialRequestService.WriteRequest(null,
                List.of(List.of(), List.of("Ali Veli"), List.of("Ece Su")), "Zeynep", null));
        assertThat(v.guestNames()).containsExactly(List.of(), List.of("Ali Veli"), List.of("Ece Su"));
        assertThat(item.getPassengerFirstName()).isEqualTo("Zeynep");
        assertThat(item.getPassengerLastName()).isEqualTo("Yılmaz");
        ArgumentCaptor<GuestNameChange> log = ArgumentCaptor.forClass(GuestNameChange.class);
        verify(changes).save(log.capture());
        assertThat(log.getValue().oldNames).isEqualTo("Ayşe Yılmaz");
        assertThat(log.getValue().newNames).isEqualTo("1. oda: Zeynep Yılmaz; 2. oda: Ali Veli; 3. oda: Ece Su");
        ArgumentCaptor<Object> ev = ArgumentCaptor.forClass(Object.class);
        verify(outbox).write(anyString(), anyString(), eq("partner-events"), anyString(), ev.capture());
        assertThat(((GuestNamesChangedEvent) ev.getValue()).getNewNames()).contains("2. oda: Ali Veli");
    }

    @Test
    void paidNamesRejectTooManyPerRoomAndAfterCheckInAndTextChange() {
        order.setStatus(OrderStatus.CONFIRMED);
        item.setCheckIn(java.time.LocalDate.now().plusDays(3));
        item.setRoomGuestsJson("[{\"adults\":1},{\"adults\":1}]");
        assertThatThrownBy(() -> service.write(customer, order.getId(), item.getId(),
                new SpecialRequestService.WriteRequest(null, List.of(List.of(), List.of("Ali Veli", "Ece Su")))))
                .satisfies(e -> assertThat(((BusinessRuleException) e).getRuleCode()).isEqualTo("SPECIAL_REQUEST_INVALID"));
        assertThatThrownBy(() -> service.write(customer, order.getId(), item.getId(),
                new SpecialRequestService.WriteRequest("Sessiz oda", List.of(List.of(), List.of("Ali Veli")))))
                .satisfies(e -> assertThat(((BusinessRuleException) e).getRuleCode()).isEqualTo("SPECIAL_REQUEST_CLOSED"));
        item.setCheckIn(java.time.LocalDate.now().minusDays(1));
        assertThatThrownBy(() -> service.write(customer, order.getId(), item.getId(),
                new SpecialRequestService.WriteRequest(null, List.of(List.of(), List.of("Ali Veli")))))
                .satisfies(e -> assertThat(((BusinessRuleException) e).getRuleCode()).isEqualTo("GUEST_NAMES_CLOSED"));
        verify(changes, never()).save(any());
    }

    @Test
    void tourItemsTakeARequest() {
        item.setVertical(OrderItemVertical.TOUR);
        var v = service.write(customer, order.getId(), item.getId(), new SpecialRequestService.WriteRequest("Vejetaryen yemek rica ediyoruz.", null));
        assertThat(v.text()).isEqualTo("Vejetaryen yemek rica ediyoruz.");
        assertThat(v.vertical()).isEqualTo("TOUR");
        assertThat(SpecialRequestService.assistance(item)).isNull();
    }

    @Test
    void disabledBusSeatsJoinTheRequestInTheMail() {
        item.setVertical(OrderItemVertical.BUS);
        item.setBusPassengersJson("[{\"name\":\"Ali\",\"seat\":\"5\",\"disabled\":true},{\"name\":\"Ece\",\"seat\":\"6\"}]");
        when(repo.findByOrderItemIdIn(List.of(item.getId()))).thenReturn(List.of());
        var base = new OrderPaidEvent.Item("BUS", "Ankara - İzmir", null, null, BigDecimal.TEN, org, null);
        assertThat(service.decorate(List.of(item), List.of(base)).get(0).specialRequest()).isEqualTo("Engelli yolcu: koltuk 5.");
        assertThat(SpecialRequestService.assistance(item)).isEqualTo("Engelli yolcu: koltuk 5");
    }

    @Test
    void paidMailItemsGetTextAndNames() {
        SpecialRequest row = row(SpecialRequest.Status.OPEN);
        row.guestNamesJson = "[[\"Ayşe Yılmaz\"],[\"Can Yılmaz\"]]";
        when(repo.findByOrderItemIdIn(List.of(item.getId()))).thenReturn(List.of(row));
        var base = new OrderPaidEvent.Item("HOTEL", "Deniz Otel", "2027-02-01", "2027-02-03", BigDecimal.TEN, org, null);
        var out = service.decorate(List.of(item), List.of(base));
        assertThat(out.get(0).specialRequest()).isEqualTo("Bebek yatağı rica ediyoruz.");
        assertThat(out.get(0).otherGuests()).isEqualTo("1. oda: Ayşe Yılmaz; 2. oda: Can Yılmaz");
    }

    private SpecialRequest row(SpecialRequest.Status status) {
        SpecialRequest r = new SpecialRequest();
        r.orderItemId = item.getId();
        r.orderId = order.getId();
        r.customerId = customer;
        r.supplierOrganizationId = org;
        r.vertical = "HOTEL";
        r.text = "Bebek yatağı rica ediyoruz.";
        r.status = status;
        r.createdAt = java.time.Instant.now();
        r.updatedAt = r.createdAt;
        return r;
    }
}
