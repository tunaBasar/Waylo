package com.waylo.crmservice.controller;

import com.waylo.crmservice.domain.Customer;
import com.waylo.crmservice.repository.CustomerRepository;
import org.junit.jupiter.api.Test;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class ContactPreferenceControllerTest {
    UUID id = UUID.randomUUID();
    CustomerRepository repo = mock(CustomerRepository.class);
    ContactPreferenceController controller = new ContactPreferenceController(repo);

    @Test void unknownCustomerReadsFalse() {
        when(repo.findById(id)).thenReturn(Optional.empty());
        assertThat(controller.get(id).getBody().data().writtenOnly()).isFalse();
    }

    @Test void putStoresTheCallersOwnPreference() {
        Customer c = new Customer();
        when(repo.findById(id)).thenReturn(Optional.of(c));
        assertThat(controller.put(id, new ContactPreferenceController.ContactPreference(true)).getBody().data().writtenOnly()).isTrue();
        assertThat(c.isWrittenOnly()).isTrue();
        verify(repo).save(c);
        assertThat(controller.put(id, null).getBody().data().writtenOnly()).isFalse();
    }
}
