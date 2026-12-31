package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;

import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** PERSONA-FIXES-CONTRACT 5.6: customerIds and code filters of GET /api/admin/orders. */
class AdminOrderServiceTest {

    private final OrderRepository orders = mock(OrderRepository.class);
    private final OrderItemRepository items = mock(OrderItemRepository.class);
    private final AdminOrderService service = new AdminOrderService(orders, items);

    @Test
    void customerIds_parsedTrimmedDeduplicated_absentMeansNoFilter() {
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        assertThat(AdminOrderService.parseCustomerIds(" " + a + " ," + b + "," + a + ",")).containsExactly(a, b);
        assertThat(AdminOrderService.parseCustomerIds(null)).isNull();
        assertThat(AdminOrderService.parseCustomerIds("  ")).isNull();
    }

    @Test
    void customerIds_moreThan100OrNotUuid_is400() {
        String many = IntStream.range(0, 101).mapToObj(i -> UUID.randomUUID().toString()).collect(Collectors.joining(","));
        assertThatThrownBy(() -> AdminOrderService.parseCustomerIds(many)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> AdminOrderService.parseCustomerIds("ayse")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.list("ADMIN", null, null, null, null, many, null, 0, 20))
                .isInstanceOf(IllegalArgumentException.class);
        verify(orders, never()).findAll(any(Specification.class), any(Pageable.class));
    }

    @Test
    void code_is8HexCharacters_caseAndHashIgnored() {
        assertThat(AdminOrderService.parseCode("#3F2A9C01")).isEqualTo("3f2a9c01");
        assertThat(AdminOrderService.parseCode(null)).isNull();
        for (String bad : new String[] {"3f2a9c0", "3f2a9c011", "zzzzzzzz"}) {
            assertThatThrownBy(() -> AdminOrderService.parseCode(bad)).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void validFilters_reachTheRepository() {
        when(orders.findAll(any(Specification.class), any(Pageable.class))).thenReturn(Page.empty());
        var page = service.list("ADMIN", null, null, null, null, UUID.randomUUID().toString(), "3f2a9c01", 0, 20);
        assertThat(page.items()).isEmpty();
        verify(orders).findAll(any(Specification.class), any(Pageable.class));
        verifyNoInteractions(items);
        assertThat(List.of()).isEmpty();
    }
}
