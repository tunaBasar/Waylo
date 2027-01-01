package com.waylo.carrentalservice.listener;

import com.waylo.carrentalservice.service.DriverLicenceService;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.mockito.Mockito.*;

/** D144 2: USER_DELETED deletes the licence and its photos; other auth events are ignored. */
class ClosedAccountListenerTest {

    @Test
    void userDeletedDeletesTheLicence_otherEventsAreIgnored() throws Exception {
        DriverLicenceService licences = mock(DriverLicenceService.class);
        ClosedAccountListener l = new ClosedAccountListener(licences);
        UUID user = UUID.randomUUID();
        l.onAuthEvent("{\"eventType\":\"WELCOME\",\"userId\":\"" + user + "\"}");
        verifyNoInteractions(licences);
        l.onAuthEvent("{\"eventType\":\"USER_DELETED\",\"userId\":\"" + user + "\"}");
        l.onAuthEvent("{\"eventType\":\"USER_DELETED\",\"userId\":\"" + user + "\"}");
        verify(licences, times(2)).deleteForClosedAccount(user);
    }
}
