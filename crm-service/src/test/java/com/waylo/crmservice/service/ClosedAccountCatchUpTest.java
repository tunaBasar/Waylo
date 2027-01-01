package com.waylo.crmservice.service;

import com.waylo.crmservice.client.ClosedAccountsClient;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

import static org.mockito.Mockito.*;

/** D144 2: the daily catch-up erases accounts closed in the window again, never before the erase-from day; a down auth stops it quietly. */
class ClosedAccountCatchUpTest {

    @Test
    void erasesTheClosedAccountsOfTheWindow_notBeforeEraseFrom() {
        ClosedAccountsClient auth = mock(ClosedAccountsClient.class);
        ClosedAccountEraser eraser = mock(ClosedAccountEraser.class);
        LocalDate today = LocalDate.now(ZoneId.of("Europe/Istanbul"));
        UUID a = UUID.randomUUID();
        when(auth.closed(today)).thenReturn(List.of(a));
        new ClosedAccountCatchUp(today, auth, eraser).run(); // erase-from today: the 30-day window is cut at today
        verify(auth).closed(today);
        verify(eraser).erase(a);
    }

    @Test
    void authDown_nothingErased() {
        ClosedAccountsClient auth = mock(ClosedAccountsClient.class);
        ClosedAccountEraser eraser = mock(ClosedAccountEraser.class);
        when(auth.closed(any())).thenThrow(new RuntimeException("down"));
        new ClosedAccountCatchUp(LocalDate.of(2027, 1, 1), auth, eraser).run();
        verifyNoInteractions(eraser);
    }
}
