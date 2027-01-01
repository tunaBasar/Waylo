package com.waylo.crmservice.controller;

import com.waylo.crmservice.domain.Customer;
import com.waylo.crmservice.exception.InvalidRequestException;
import com.waylo.crmservice.repository.CustomerRepository;
import org.junit.jupiter.api.Test;

import java.util.Collections;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class CustomerBillingPhonesTest {

    private final CustomerRepository customers = mock(CustomerRepository.class);
    private final CustomerBillingController controller = new CustomerBillingController(customers);

    private Customer customer(UUID id, String phone) {
        Customer c = mock(Customer.class);
        when(c.getId()).thenReturn(id);
        when(c.getPhone()).thenReturn(phone);
        return c;
    }

    @Test
    void phones_onlyThePhone_andCustomersWithoutOneAreLeftOut() {
        UUID a = UUID.randomUUID(), b = UUID.randomUUID();
        // built before the stubbing: a mock created inside thenReturn(...) is an UnfinishedStubbingException
        List<Customer> found = List.of(customer(a, "+905321112233"), customer(b, " "));
        when(customers.findAllById(any())).thenReturn(found);

        var out = controller.phones(List.of(a, b, a)).getBody().data();

        assertThat(out).containsExactly(new CustomerBillingController.PhoneResponse(a, "+905321112233"));
    }

    @Test
    void phones_atMost200Ids() {
        assertThatThrownBy(() -> controller.phones(Collections.nCopies(201, UUID.randomUUID())))
                .isInstanceOf(InvalidRequestException.class);
    }
}
