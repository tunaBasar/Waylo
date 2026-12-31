package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import feign.FeignException;
import feign.Request;
import jakarta.persistence.EntityManager;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/**
 * DECISIONS-3112 2.3 on a real PostgreSQL (Flyway V33): an outage is retried with a pause until it works, a business
 * answer ends the work, a failing event never blocks the next one, a redelivery adds nothing, locks come before the read.
 */
@Testcontainers
class CarLicenceRefundServiceIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static JdbcTemplate jdbc;
    static DataSourceTransactionManager txm;

    private final OrderService orders = mock(OrderService.class);
    private final OrderItemRepository items = mock(OrderItemRepository.class);
    private final EntityManager em = mock(EntityManager.class);
    private CarLicenceRefundService service;

    @BeforeAll
    static void migrate() {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        DriverManagerDataSource ds = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        jdbc = new JdbcTemplate(ds);
        txm = new DataSourceTransactionManager(ds);
    }

    @BeforeEach
    void setUp() {
        jdbc.update("DELETE FROM car_licence_refunds");
        service = new CarLicenceRefundService(jdbc, txm, orders, items, em);
    }

    private OrderItem car(UUID rental, UUID order) {
        OrderItem i = new OrderItem();
        i.setId(UUID.randomUUID());
        i.setOrderId(order);
        i.setVertical(OrderItemVertical.CAR);
        i.setFulfillmentRef(rental);
        when(items.findByFulfillmentRef(rental)).thenReturn(List.of(i));
        return i;
    }

    private static Map<String, Object> row(UUID rental) {
        return jdbc.queryForMap("SELECT attempts, done_at, outcome, next_attempt_at > now() AS later FROM car_licence_refunds WHERE rental_id = ?", rental);
    }

    private static FeignException status(int s) {
        Request req = Request.create(Request.HttpMethod.POST, "/internal/escrow", Map.of(), new byte[0], StandardCharsets.UTF_8, null);
        return FeignException.errorStatus("cancel", feign.Response.builder().status(s).reason("x").request(req)
                .headers(Map.of()).body(new byte[0]).build());
    }

    @Test
    void refund_runsTheWaylonCancelPath_withTheDeadlineText_locksBeforeTheRead() {
        UUID rental = UUID.randomUUID(), order = UUID.randomUUID();
        OrderItem i = car(rental, order);
        service.enqueue(rental, "LICENCE_DEADLINE");
        assertThat(service.process(rental)).isTrue();
        var o = inOrder(items, em, orders);
        o.verify(items).lockVoucherOfItem(i.getId());
        o.verify(items).lockItem(i.getId());
        o.verify(em).refresh(i);
        o.verify(orders).carrierCancelBus(order, List.of(rental), CarLicenceRefundService.DEADLINE_TEXT);
        assertThat(row(rental).get("outcome")).isEqualTo("DONE");
        assertThat(service.due(10)).isEmpty();
    }

    @Test
    void outage_isRetriedLaterUntilItWorks() {
        UUID rental = UUID.randomUUID(), order = UUID.randomUUID();
        car(rental, order);
        service.enqueue(rental, "LICENCE_DEADLINE");
        doThrow(status(503)).doThrow(new feign.RetryableException(-1, "connect timed out", Request.HttpMethod.POST, (Long) null,
                        Request.create(Request.HttpMethod.POST, "/", Map.of(), new byte[0], StandardCharsets.UTF_8, null)))
                .doNothing().when(orders).carrierCancelBus(eq(order), any(), any());
        assertThat(service.process(rental)).isFalse();
        assertThat(row(rental).get("done_at")).isNull();
        assertThat(row(rental).get("later")).isEqualTo(true);
        assertThat(service.due(10)).isEmpty(); // waits for its pause
        assertThat(service.process(rental)).isFalse(); // the job would call it after the pause; still down
        assertThat(((Number) row(rental).get("attempts")).intValue()).isEqualTo(2);
        assertThat(service.process(rental)).isTrue();
        assertThat(row(rental).get("outcome")).isEqualTo("DONE");
    }

    @Test
    void businessAnswer422_endsTheWork() {
        UUID rental = UUID.randomUUID(), order = UUID.randomUUID();
        car(rental, order);
        service.enqueue(rental, "LICENCE_DEADLINE");
        doThrow(status(422)).when(orders).carrierCancelBus(eq(order), any(), any());
        assertThat(service.process(rental)).isTrue();
        assertThat(row(rental).get("outcome")).isEqualTo("FINAL_ANSWER");
        assertThat(row(rental).get("done_at")).isNotNull();
    }

    @Test
    void faultsOnOurSide_401_403_404_400_areRetried_andTheRefundGoesThroughLater() {
        UUID rental = UUID.randomUUID(), order = UUID.randomUUID();
        car(rental, order);
        service.enqueue(rental, "LICENCE_DEADLINE");
        doThrow(status(401)).doThrow(status(403)).doThrow(status(404)).doThrow(status(400)).doNothing()
                .when(orders).carrierCancelBus(eq(order), any(), any());
        for (int i = 0; i < 4; i++) {
            assertThat(service.process(rental)).isFalse();
            assertThat(row(rental).get("done_at")).isNull();
        }
        assertThat(((Number) row(rental).get("attempts")).intValue()).isEqualTo(4);
        assertThat(service.process(rental)).isTrue();
        assertThat(row(rental).get("outcome")).isEqualTo("DONE");
    }

    @Test
    void conflict409_endsTheWork() {
        assertThat(CarLicenceRefundService.isFinal(status(409))).isTrue();
        assertThat(CarLicenceRefundService.isFinal(status(429))).isFalse();
        assertThat(CarLicenceRefundService.isFinal(status(500))).isFalse();
    }

    @Test
    void aFailingEvent_neverBlocksTheNext() {
        UUID bad = UUID.randomUUID(), good = UUID.randomUUID(), o1 = UUID.randomUUID(), o2 = UUID.randomUUID();
        car(bad, o1);
        car(good, o2);
        doThrow(status(503)).when(orders).carrierCancelBus(eq(o1), any(), any());
        service.enqueue(bad, "LICENCE_DEADLINE");
        service.enqueue(good, "LICENCE_CHECK_FAILED");
        for (UUID r : service.due(10)) service.process(r);
        verify(orders).carrierCancelBus(o2, List.of(good), CarLicenceRefundService.CHECK_FAILED_TEXT);
        assertThat(row(good).get("outcome")).isEqualTo("DONE");
        assertThat(row(bad).get("done_at")).isNull();
    }

    @Test
    void redelivery_addsNothing_andADoneRowIsNotWorkedAgain() {
        UUID rental = UUID.randomUUID(), order = UUID.randomUUID();
        car(rental, order);
        service.enqueue(rental, "LICENCE_DEADLINE");
        service.enqueue(rental, "LICENCE_DEADLINE");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM car_licence_refunds", Integer.class)).isEqualTo(1);
        service.process(rental);
        service.process(rental);
        verify(orders, times(1)).carrierCancelBus(any(), any(), any());
    }

    @Test
    void unpaidHoldWithoutOrderItem_endsWithoutRefund() {
        UUID rental = UUID.randomUUID();
        when(items.findByFulfillmentRef(rental)).thenReturn(List.of());
        service.enqueue(rental, "LICENCE_DEADLINE");
        assertThat(service.process(rental)).isTrue();
        assertThat(row(rental).get("outcome")).isEqualTo("NO_ORDER_ITEM");
        verifyNoInteractions(orders);
    }
}
