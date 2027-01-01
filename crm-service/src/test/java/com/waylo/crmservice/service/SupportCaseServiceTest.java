package com.waylo.crmservice.service;

import com.waylo.crmservice.client.AuthAccessClient;
import com.waylo.crmservice.client.OrderClient;
import com.waylo.crmservice.domain.SupportCase;
import com.waylo.crmservice.domain.SupportMessage;
import com.waylo.crmservice.dto.SupportDtos.CaseResponse;
import com.waylo.crmservice.dto.SupportDtos.OpenCaseRequest;
import com.waylo.crmservice.event.OutboxWriter;
import com.waylo.crmservice.event.SupportCaseUpdatedEvent;
import com.waylo.crmservice.exception.AccessDeniedException;
import com.waylo.crmservice.exception.BusinessRuleException;
import com.waylo.crmservice.exception.InvalidRequestException;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.repository.SupportCaseRepository;
import com.waylo.crmservice.repository.SupportMessageRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.lang.reflect.Method;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class SupportCaseServiceTest {

    private final SupportCaseRepository cases = mock(SupportCaseRepository.class);
    private final SupportMessageRepository messages = mock(SupportMessageRepository.class);
    private final OrderClient orders = mock(OrderClient.class);
    private final AuthAccessClient access = mock(AuthAccessClient.class);
    private final OutboxWriter outbox = mock(OutboxWriter.class);
    private final com.waylo.crmservice.repository.SupportMessagePhotoRepository photos = mock(com.waylo.crmservice.repository.SupportMessagePhotoRepository.class);
    private final SupportCaseService service = new SupportCaseService(cases, messages, orders, access, outbox, photos, null);

    private final UUID customerA = UUID.randomUUID();
    private final UUID customerB = UUID.randomUUID();
    private final UUID orgA = UUID.randomUUID();
    private final UUID orgB = UUID.randomUUID();
    private final UUID orderId = UUID.randomUUID();
    private final UUID itemId = UUID.randomUUID();
    private final List<SupportMessage> stored = new ArrayList<>();

    @BeforeEach
    void setUp() {
        when(cases.save(any(SupportCase.class))).thenAnswer(i -> i.getArgument(0));
        when(messages.save(any(SupportMessage.class))).thenAnswer(i -> {
            stored.add(i.getArgument(0));
            return i.getArgument(0);
        });
        when(messages.findByCaseIdOrderByCreatedAtAsc(any())).thenAnswer(i -> stored);
        when(orders.getOrder(orderId)).thenReturn(new OrderClient.Envelope<>(true,
                new OrderClient.OrderDto(orderId, customerA, "CONFIRMED", List.of(new OrderClient.ItemDto(itemId, orgA))), null));
    }

    private SupportCase caseOf(UUID customer, UUID org) {
        SupportCase c = new SupportCase(customer, orderId, itemId, org, "subject", Instant.now());
        when(cases.findById(c.getId())).thenReturn(Optional.of(c));
        return c;
    }

    private void allow(UUID user, UUID org, boolean allowed) {
        when(access.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(allowed, List.of()));
    }

    // ---- ownership ----

    @Test
    void openOnOwnOrderStoresSupplierAndFirstMessage() {
        CaseResponse r = service.open(customerA, new OpenCaseRequest(orderId, itemId, " Late ", " Hello "));
        assertThat(r.status()).isEqualTo(SupportCase.Status.OPEN);
        assertThat(r.supplierOrganizationId()).isEqualTo(orgA);
        assertThat(r.subject()).isEqualTo("Late");
        assertThat(r.messages()).hasSize(1);
        assertThat(r.messages().get(0).authorRole()).isEqualTo(SupportMessage.Role.CUSTOMER);
    }

    @Test
    void openOnForeignOrderIsNotFoundAndNothingIsSaved() {
        assertThatThrownBy(() -> service.open(customerB, new OpenCaseRequest(orderId, null, "s", "m")))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(cases, never()).save(any());
        verify(messages, never()).save(any());
    }

    @Test
    void openWithItemOfAnotherOrderIsNotFound() {
        assertThatThrownBy(() -> service.open(customerA, new OpenCaseRequest(orderId, UUID.randomUUID(), "s", "m")))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void customerCannotReadOrCloseForeignCase() {
        SupportCase c = caseOf(customerA, orgA);
        assertThatThrownBy(() -> service.getMine(customerB, c.getId())).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.closeMine(customerB, c.getId())).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.customerReply(customerB, c.getId(), "x")).isInstanceOf(ResourceNotFoundException.class);
    }

    // ---- partner org isolation ----

    @Test
    void partnerWithoutPermissionIsDenied() {
        UUID partner = UUID.randomUUID();
        allow(partner, orgB, false);
        assertThatThrownBy(() -> service.listForOrganization(partner, orgB)).isInstanceOf(AccessDeniedException.class);
        verify(cases, never()).findTop200BySupplierOrganizationIdOrderByCreatedAtDesc(any());
    }

    @Test
    void d148_caseGetsTheHotelOfItsItem_andHotelStaffOfAnotherHotelSeesNeitherListNorCase() {
        UUID hotelA = UUID.randomUUID(), hotelB = UUID.randomUUID();
        when(orders.getOrder(orderId)).thenReturn(new OrderClient.Envelope<>(true,
                new OrderClient.OrderDto(orderId, customerA, "CONFIRMED", List.of(new OrderClient.ItemDto(itemId, orgA, hotelA))), null));
        var saved = org.mockito.ArgumentCaptor.forClass(SupportCase.class);
        service.open(customerA, new OpenCaseRequest(orderId, null, "s", "m"));
        verify(cases).save(saved.capture());
        assertThat(saved.getValue().getHotelId()).isEqualTo(hotelA);
        SupportCase c = saved.getValue();
        when(cases.findById(c.getId())).thenReturn(Optional.of(c));

        UUID staffB = UUID.randomUUID();
        when(access.check(staffB, orgA, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_STAFF"), false, List.of(hotelB)));
        when(cases.findTop200BySupplierOrganizationIdAndHotelIdInOrderByCreatedAtDesc(orgA, List.of(hotelB))).thenReturn(List.of());
        assertThat(service.listForOrganization(staffB, orgA)).isEmpty();
        verify(cases, never()).findTop200BySupplierOrganizationIdOrderByCreatedAtDesc(any());
        assertThatThrownBy(() -> service.getForOrganization(staffB, orgA, c.getId())).isInstanceOf(ResourceNotFoundException.class);

        UUID staffA = UUID.randomUUID();
        when(access.check(staffA, orgA, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_STAFF"), false, List.of(hotelA)));
        assertThat(service.getForOrganization(staffA, orgA, c.getId()).id()).isEqualTo(c.getId());
    }

    @Test
    void partnerOfOtherOrganizationCannotAnswerCase() {
        UUID partnerB = UUID.randomUUID();
        SupportCase c = caseOf(customerA, orgA);
        allow(partnerB, orgB, true);   // allowed in ITS org, but the case belongs to orgA
        assertThatThrownBy(() -> service.partnerReply(partnerB, orgB, c.getId(), "hi")).isInstanceOf(ResourceNotFoundException.class);
        assertThat(c.getStatus()).isEqualTo(SupportCase.Status.OPEN);
    }

    @Test
    void partnerReplySetsAnswered() {
        UUID partnerA = UUID.randomUUID();
        SupportCase c = caseOf(customerA, orgA);
        allow(partnerA, orgA, true);
        CaseResponse r = service.partnerReply(partnerA, orgA, c.getId(), "we look into it");
        assertThat(r.status()).isEqualTo(SupportCase.Status.ANSWERED);
        assertThat(stored.get(0).getAuthorRole()).isEqualTo(SupportMessage.Role.PARTNER);
    }

    // ---- status transitions ----

    @Test
    void customerFollowUpReopensAnsweredCase() {
        SupportCase c = caseOf(customerA, orgA);
        c.onMessage(SupportMessage.Role.PARTNER, Instant.now());
        assertThat(c.getStatus()).isEqualTo(SupportCase.Status.ANSWERED);
        assertThat(service.customerReply(customerA, c.getId(), "thanks, one more thing").status()).isEqualTo(SupportCase.Status.OPEN);
    }

    @Test
    void closedCaseRejectsMessagesAndStaysClosed() {
        SupportCase c = caseOf(customerA, orgA);
        assertThat(service.closeMine(customerA, c.getId()).status()).isEqualTo(SupportCase.Status.CLOSED);
        assertThatThrownBy(() -> service.customerReply(customerA, c.getId(), "x"))
                .isInstanceOf(BusinessRuleException.class).extracting("ruleCode").isEqualTo("CASE_CLOSED");
        assertThatThrownBy(() -> service.adminReply(UUID.randomUUID(), c.getId(), "x")).isInstanceOf(BusinessRuleException.class);
        assertThat(service.closeMine(customerA, c.getId()).status()).isEqualTo(SupportCase.Status.CLOSED);   // idempotent
    }

    @Test
    void adminReplyAnswersAndAdminCloseCloses() {
        SupportCase c = caseOf(customerA, null);
        assertThat(service.adminReply(UUID.randomUUID(), c.getId(), "admin here").status()).isEqualTo(SupportCase.Status.ANSWERED);
        assertThat(service.adminClose(c.getId()).status()).isEqualTo(SupportCase.Status.CLOSED);
    }

    // ---- append-only ----

    @Test
    void messageEntityHasNoSettersAndNoUpdatableColumns() {
        for (Method m : SupportMessage.class.getDeclaredMethods()) {
            assertThat(m.getName()).doesNotStartWith("set");
        }
        for (var f : SupportMessage.class.getDeclaredFields()) {
            var col = f.getAnnotation(jakarta.persistence.Column.class);
            if (col != null) assertThat(col.updatable()).as(f.getName()).isFalse();
        }
    }

    @Test
    void serviceNeverDeletesMessages() {
        SupportCase c = caseOf(customerA, orgA);
        service.customerReply(customerA, c.getId(), "one");
        service.closeMine(customerA, c.getId());
        verify(messages, never()).delete(any());
        verify(messages, never()).deleteAll();
        verify(messages, never()).deleteById(any());
    }

    @Test
    void migrationInstallsAppendOnlyTrigger() throws Exception {
        String sql = new String(getClass().getResourceAsStream("/db/migration/V2__support_cases.sql").readAllBytes());
        assertThat(sql).contains("BEFORE UPDATE OR DELETE ON support_messages").contains("BEFORE TRUNCATE ON support_messages");
    }

    // ---- RM-36 e-mail outbox ----

    private SupportCaseUpdatedEvent oneEvent(SupportCase c) {
        ArgumentCaptor<Object> ev = ArgumentCaptor.forClass(Object.class);
        verify(outbox, times(1)).write(eq("SUPPORT_CASE"), eq(c.getId().toString()), eq("support-events"),
                eq(c.getId().toString()), ev.capture());
        return (SupportCaseUpdatedEvent) ev.getValue();
    }

    @Test
    void partnerReplyWritesAnsweredOutboxRow() {
        UUID partnerA = UUID.randomUUID();
        SupportCase c = caseOf(customerA, orgA);
        allow(partnerA, orgA, true);
        service.partnerReply(partnerA, orgA, c.getId(), "we look into it");
        SupportCaseUpdatedEvent e = oneEvent(c);
        assertThat(e.getKind()).isEqualTo(SupportCaseUpdatedEvent.Kind.ANSWERED);
        assertThat(e.getAuthorRole()).isEqualTo(SupportCaseUpdatedEvent.AuthorRole.PARTNER);
        assertThat(e.getCustomerId()).isEqualTo(customerA);
        assertThat(e.getSubject()).isEqualTo("subject");
    }

    @Test
    void adminReplyWritesAnsweredOutboxRow() {
        SupportCase c = caseOf(customerA, orgA);
        service.adminReply(UUID.randomUUID(), c.getId(), "admin here");
        SupportCaseUpdatedEvent e = oneEvent(c);
        assertThat(e.getKind()).isEqualTo(SupportCaseUpdatedEvent.Kind.ANSWERED);
        assertThat(e.getAuthorRole()).isEqualTo(SupportCaseUpdatedEvent.AuthorRole.ADMIN);
    }

    @Test
    void adminCloseWritesClosedOutboxRow() {
        SupportCase c = caseOf(customerA, orgA);
        service.adminClose(c.getId());
        SupportCaseUpdatedEvent e = oneEvent(c);
        assertThat(e.getKind()).isEqualTo(SupportCaseUpdatedEvent.Kind.CLOSED);
        assertThat(e.getAuthorRole()).isEqualTo(SupportCaseUpdatedEvent.AuthorRole.ADMIN);
    }

    @Test
    void customerCloseWritesNoOutboxRow() {
        SupportCase c = caseOf(customerA, orgA);
        service.closeMine(customerA, c.getId());
        verifyNoInteractions(outbox);
    }

    @Test
    void customerMessageWritesCustomerMessageOutboxRowWithSupplier() {
        SupportCase c = caseOf(customerA, orgA);
        service.customerReply(customerA, c.getId(), "hello");
        SupportCaseUpdatedEvent e = oneEvent(c);
        assertThat(e.getKind()).isEqualTo(SupportCaseUpdatedEvent.Kind.CUSTOMER_MESSAGE);
        assertThat(e.getAuthorRole()).isEqualTo(SupportCaseUpdatedEvent.AuthorRole.CUSTOMER);
        assertThat(e.getSupplierOrganizationId()).isEqualTo(orgA);
    }

    @Test
    void openWritesCreatedOutboxRowWithSupplier() {
        CaseResponse r = service.open(customerA, new OpenCaseRequest(orderId, itemId, "Late", "Hello"));
        ArgumentCaptor<Object> ev = ArgumentCaptor.forClass(Object.class);
        verify(outbox, times(1)).write(eq("SUPPORT_CASE"), eq(r.id().toString()), eq("support-events"),
                eq(r.id().toString()), ev.capture());
        SupportCaseUpdatedEvent e = (SupportCaseUpdatedEvent) ev.getValue();
        assertThat(e.getKind()).isEqualTo(SupportCaseUpdatedEvent.Kind.CREATED);
        assertThat(e.getSupplierOrganizationId()).isEqualTo(orgA);
        assertThat(e.getCustomerId()).isEqualTo(customerA);
        assertThat(e.getTopic()).as("order case carries no topic").isNull();
        assertThat(e.getOrderId()).isEqualTo(orderId);
    }

    // ---- PERSONA-FIXES 11.1: a case without an order ----

    @Test
    void openOnTopicStoresNoOrderNoSupplierAndWritesTopicInTheEvent() {
        CaseResponse r = service.open(customerA, new OpenCaseRequest(null, null, " Rampa var mı? ", " Mesaj ", SupportCase.Topic.ACCESSIBILITY));
        assertThat(r.orderId()).isNull();
        assertThat(r.supplierOrganizationId()).isNull();
        assertThat(r.topic()).isEqualTo(SupportCase.Topic.ACCESSIBILITY);
        assertThat(r.subject()).isEqualTo("Rampa var mı?");
        assertThat(r.messages()).hasSize(1);
        verifyNoInteractions(orders);   // no order is looked up
        SupportCaseUpdatedEvent e = (SupportCaseUpdatedEvent) captureEvent(r.id());
        assertThat(e.getKind()).isEqualTo(SupportCaseUpdatedEvent.Kind.CREATED);
        assertThat(e.getOrderId()).isNull();
        assertThat(e.getTopic()).isEqualTo("ACCESSIBILITY");
        assertThat(e.getSupplierOrganizationId()).isNull();
    }

    @Test
    void openWithOrderAndTopicIsBadRequest() {
        assertThatThrownBy(() -> service.open(customerA, new OpenCaseRequest(orderId, null, "s", "m", SupportCase.Topic.GENERAL)))
                .isInstanceOf(InvalidRequestException.class);
        verify(cases, never()).save(any());
    }

    @Test
    void dateChangeBelongsToTheOrderAndItsCompany() {
        CaseResponse r = service.open(customerA, new OpenCaseRequest(orderId, itemId, "Tarih değişikliği", "12-15 Mart yerine 19-22 Mart", SupportCase.Topic.DATE_CHANGE));
        assertThat(r.topic()).isEqualTo(SupportCase.Topic.DATE_CHANGE);
        assertThat(r.supplierOrganizationId()).isEqualTo(orgA);
    }

    @Test
    void dateChangeWithoutAnOrderIsBadRequest() {
        assertThatThrownBy(() -> service.open(customerA, new OpenCaseRequest(null, null, "s", "m", SupportCase.Topic.DATE_CHANGE)))
                .isInstanceOf(InvalidRequestException.class);
        verify(cases, never()).save(any());
    }

    @Test
    void openWithNeitherOrderNorTopicIsBadRequest() {
        assertThatThrownBy(() -> service.open(customerA, new OpenCaseRequest(null, null, "s", "m", null)))
                .isInstanceOf(InvalidRequestException.class);
        verify(cases, never()).save(any());
    }

    @Test
    void sixthOpenCaseWithoutOrderIsRefusedWithSupportLimit() {
        when(cases.countByCustomerIdAndOrderIdIsNullAndStatusNot(customerA, SupportCase.Status.CLOSED)).thenReturn(5L);
        assertThatThrownBy(() -> service.open(customerA, new OpenCaseRequest(null, null, "s", "m", SupportCase.Topic.GENERAL)))
                .isInstanceOfSatisfying(BusinessRuleException.class, ex -> {
                    assertThat(ex.getRuleCode()).isEqualTo("SUPPORT_LIMIT");
                    assertThat(ex.getMessage()).isEqualTo("Kapanmamış 5 talebiniz var. Yenisini açmadan önce birini kapatın.");
                });
        verify(cases, never()).save(any());
    }

    @Test
    void fifthOpenCaseWithoutOrderIsStillAccepted() {
        when(cases.countByCustomerIdAndOrderIdIsNullAndStatusNot(customerA, SupportCase.Status.CLOSED)).thenReturn(4L);
        assertThat(service.open(customerA, new OpenCaseRequest(null, null, "s", "m", SupportCase.Topic.BUSINESS)).topic())
                .isEqualTo(SupportCase.Topic.BUSINESS);
    }

    @Test
    void orderCasesAreNotLimited() {
        when(cases.countByCustomerIdAndOrderIdIsNullAndStatusNot(any(), any())).thenReturn(99L);
        assertThat(service.open(customerA, new OpenCaseRequest(orderId, itemId, "s", "m")).orderId()).isEqualTo(orderId);
    }

    @Test
    void partnerCannotReadOrAnswerACaseWithoutAnOrder() {
        UUID partner = UUID.randomUUID();
        allow(partner, orgA, true);
        SupportCase c = SupportCase.onTopic(customerA, SupportCase.Topic.BUSINESS, "Başvuru", Instant.now());
        when(cases.findById(c.getId())).thenReturn(Optional.of(c));
        assertThatThrownBy(() -> service.getForOrganization(partner, orgA, c.getId())).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.partnerReply(partner, orgA, c.getId(), "hi")).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void customerCanReplyAndCloseHisTopicCaseAndAdminAnswersIt() {
        SupportCase c = SupportCase.onTopic(customerA, SupportCase.Topic.GENERAL, "Soru", Instant.now());
        when(cases.findById(c.getId())).thenReturn(Optional.of(c));
        assertThat(service.customerReply(customerA, c.getId(), "ek").topic()).isEqualTo(SupportCase.Topic.GENERAL);
        assertThat(service.adminReply(UUID.randomUUID(), c.getId(), "yanıt").status()).isEqualTo(SupportCase.Status.ANSWERED);
        assertThatThrownBy(() -> service.closeMine(customerB, c.getId())).isInstanceOf(ResourceNotFoundException.class);
        assertThat(service.closeMine(customerA, c.getId()).status()).isEqualTo(SupportCase.Status.CLOSED);
    }

    @Test
    void migrationMakesOrderNullableAndRequiresExactlyOneOfOrderAndTopic() throws Exception {
        String sql = new String(getClass().getResourceAsStream("/db/migration/V11__support_case_topic.sql").readAllBytes());
        assertThat(sql).contains("ALTER COLUMN order_id DROP NOT NULL")
                .contains("ADD COLUMN topic")
                .contains("(order_id IS NULL) <> (topic IS NULL)")
                .contains("topic IS NULL OR supplier_organization_id IS NULL");
    }

    private Object captureEvent(UUID caseId) {
        ArgumentCaptor<Object> ev = ArgumentCaptor.forClass(Object.class);
        verify(outbox, times(1)).write(eq("SUPPORT_CASE"), eq(caseId.toString()), eq("support-events"), eq(caseId.toString()), ev.capture());
        return ev.getValue();
    }

    // ---- D134 dispute case file ----

    @Test
    void internalRemarkIsHiddenFromCustomerAndCompanyAndChangesNothing() {
        SupportCase c = caseOf(customerA, orgA);
        UUID admin = UUID.randomUUID();
        UUID partner = UUID.randomUUID();
        allow(partner, orgA, true);
        CaseResponse waylo = service.adminReply(admin, c.getId(), "only us", true);
        assertThat(waylo.messages()).singleElement().satisfies(m -> assertThat(m.internal()).isTrue());
        assertThat(c.getStatus()).isEqualTo(SupportCase.Status.OPEN);
        verify(outbox, never()).write(any(), any(), any(), any(), any());
        assertThat(service.getMine(customerA, c.getId()).messages()).isEmpty();
        assertThat(service.getForOrganization(partner, orgA, c.getId()).messages()).isEmpty();
    }

    @Test
    void companyQuestionWaitsForTheCompanyAndItsAnswerCarriesPhotos() {
        SupportCase c = caseOf(customerA, orgA);
        UUID partner = UUID.randomUUID();
        allow(partner, orgA, true);
        CaseResponse asked = service.adminAskCompany(UUID.randomUUID(), c.getId(), "Send the damage photos");
        assertThat(asked.companyAskedAt()).isNotNull();
        assertThat(asked.messages().get(0).kind()).isEqualTo(SupportMessage.Kind.COMPANY_QUESTION);
        ArgumentCaptor<Object> ev = ArgumentCaptor.forClass(Object.class);
        verify(outbox).write(any(), any(), any(), any(), ev.capture());
        assertThat(((SupportCaseUpdatedEvent) ev.getValue()).getKind()).isEqualTo(SupportCaseUpdatedEvent.Kind.COMPANY_QUESTION);

        UUID photoId = UUID.randomUUID();
        when(photos.attach(eq(c.getId()), any(), eq(java.util.Set.of(photoId)))).thenReturn(1);
        when(photos.findSentRefs(c.getId())).thenAnswer(i -> List.of(ref(photoId, stored.get(1).getId())));
        CaseResponse answered = service.partnerReply(partner, orgA, c.getId(), "Here", List.of(photoId));
        assertThat(answered.companyAskedAt()).isNull();
        assertThat(answered.messages().get(1).kind()).isEqualTo(SupportMessage.Kind.COMPANY_ANSWER);
        assertThat(answered.messages().get(1).photoIds()).containsExactly(photoId);
        // a customer sees the question and the answer
        assertThat(service.getMine(customerA, c.getId()).messages()).hasSize(2);
    }

    @Test
    void photoOfAnotherCaseIsRefused() {
        SupportCase c = caseOf(customerA, orgA);
        UUID partner = UUID.randomUUID();
        allow(partner, orgA, true);
        UUID foreign = UUID.randomUUID();
        when(photos.attach(eq(c.getId()), any(), any())).thenReturn(0); // belongs to another case or was sent already
        assertThatThrownBy(() -> service.partnerReply(partner, orgA, c.getId(), "Here", List.of(foreign)))
                .isInstanceOf(InvalidRequestException.class);
    }

    private static com.waylo.crmservice.repository.SupportMessagePhotoRepository.PhotoRef ref(UUID id, UUID messageId) {
        return new com.waylo.crmservice.repository.SupportMessagePhotoRepository.PhotoRef() {
            public UUID getId() { return id; }
            public UUID getMessageId() { return messageId; }
        };
    }

    @Test
    void openingACaseNeverReadsPhotoBytes() {
        SupportCase c = caseOf(customerA, orgA);
        when(photos.findSentRefs(c.getId())).thenReturn(List.of());
        service.getMine(customerA, c.getId());
        service.getAny(c.getId());
        verify(photos, times(2)).findSentRefs(c.getId());
        verify(photos, never()).findById(any());
        verify(photos, never()).findAll();
        verify(photos, never()).findAllById(any());
        // the projection has no way to carry the bytes
        assertThat(java.util.Arrays.stream(com.waylo.crmservice.repository.SupportMessagePhotoRepository.PhotoRef.class.getMethods())
                .map(java.lang.reflect.Method::getName)).containsExactlyInAnyOrder("getId", "getMessageId");
    }

    @Test
    void askingTheCompanyOnAClosedCaseIsCaseClosed() {
        SupportCase c = caseOf(customerA, orgA);
        c.close(Instant.now());
        assertThatThrownBy(() -> service.adminAskCompany(UUID.randomUUID(), c.getId(), "q"))
                .isInstanceOf(BusinessRuleException.class).hasFieldOrPropertyWithValue("ruleCode", "CASE_CLOSED");
        verify(messages, never()).save(any());
    }

    @Test
    void photoTypeComesFromTheBytesAndTheCaseHoldsAtMostForty() {
        assertThat(SupportCaseService.photoType(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0})).isEqualTo("image/jpeg");
        assertThat(SupportCaseService.photoType(new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47})).isEqualTo("image/png");
        assertThat(SupportCaseService.photoType("<svg>".getBytes())).isNull();
        SupportCase c = caseOf(customerA, orgA);
        UUID partner = UUID.randomUUID();
        allow(partner, orgA, true);
        org.springframework.mock.web.MockMultipartFile html = new org.springframework.mock.web.MockMultipartFile(
                "file", "a.jpg", "image/jpeg", "<html>".getBytes());
        assertThatThrownBy(() -> service.partnerUploadPhoto(partner, orgA, c.getId(), html)).isInstanceOf(InvalidRequestException.class);
        when(photos.countByCaseId(c.getId())).thenReturn(40L);
        org.springframework.mock.web.MockMultipartFile jpeg = new org.springframework.mock.web.MockMultipartFile(
                "file", "a.jpg", "image/jpeg", new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xD9});
        assertThatThrownBy(() -> service.partnerUploadPhoto(partner, orgA, c.getId(), jpeg)).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void companyQuestionNeedsACompany() {
        SupportCase c = SupportCase.onTopic(customerA, SupportCase.Topic.GENERAL, "s", Instant.now());
        when(cases.findById(c.getId())).thenReturn(Optional.of(c));
        assertThatThrownBy(() -> service.adminAskCompany(UUID.randomUUID(), c.getId(), "q")).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void outcomeIsStoredAndSettledNeedsAnAmount() {
        SupportCase c = caseOf(customerA, orgA);
        UUID admin = UUID.randomUUID();
        assertThatThrownBy(() -> service.adminDecide(admin, c.getId(),
                new com.waylo.crmservice.dto.SupportDtos.OutcomeRequest(SupportCase.Outcome.SETTLED, null, null, "agreed half")))
                .isInstanceOf(InvalidRequestException.class);
        CaseResponse r = service.adminDecide(admin, c.getId(), new com.waylo.crmservice.dto.SupportDtos.OutcomeRequest(
                SupportCase.Outcome.SETTLED, new java.math.BigDecimal("750.00"), null, "Half of the damage"));
        assertThat(r.outcome().outcome()).isEqualTo(SupportCase.Outcome.SETTLED);
        assertThat(r.outcome().amount()).isEqualByComparingTo("750");
        assertThat(r.outcome().currency()).isEqualTo("TRY");
        assertThat(service.getMine(customerA, c.getId()).outcome().reason()).isEqualTo("Half of the damage");
    }

    @Test
    void waitingDisputesCountsOnlyThoseOlderThanThreeDays() {
        Instant now = Instant.parse("2027-01-10T10:00:00Z");
        SupportCase old = new SupportCase(customerA, orderId, itemId, orgA, SupportCaseService.DISPUTE_SUBJECT, now.minus(java.time.Duration.ofDays(4)));
        SupportCase fresh = new SupportCase(customerA, orderId, itemId, orgA, SupportCaseService.DISPUTE_SUBJECT, now.minus(java.time.Duration.ofDays(1)));
        when(cases.findTop50BySubjectAndOrderIdIsNotNullAndOutcomeIsNullAndStatusNotOrderByCreatedAtAsc(SupportCaseService.DISPUTE_SUBJECT, SupportCase.Status.CLOSED))
                .thenReturn(List.of(old, fresh));
        var w = service.waitingDisputes(now);
        assertThat(w.count()).isEqualTo(1);
        assertThat(w.caseIds()).containsExactly(old.getId());
        assertThat(w.oldestCreatedAt()).isEqualTo(old.getCreatedAt());
    }
}
