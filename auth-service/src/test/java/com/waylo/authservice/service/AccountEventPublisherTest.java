package com.waylo.authservice.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.waylo.authservice.event.OutboxWriter;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/** DECISIONS-3112 9.3: the account's language reaches the notification service inside the auth event. */
class AccountEventPublisherTest {

    private String publish(String language) {
        OutboxWriter writer = mock(OutboxWriter.class);
        new AccountEventPublisher(writer, new ObjectMapper()).publish(
                new AccountService.AuthEvent("VERIFICATION_CODE", UUID.randomUUID(), "a@b.test", "A B", "123456", language));
        ArgumentCaptor<Object> json = ArgumentCaptor.forClass(Object.class);
        verify(writer).write(eq("USER"), any(), eq("auth-events"), any(), json.capture());
        return String.valueOf(json.getValue());
    }

    @Test
    void englishAccountSendsLanguageInThePayload() {
        assertThat(publish("en")).contains("\"language\":\"en\"");
    }

    @Test
    void accountWithoutChoiceSendsNoLanguage() {
        assertThat(publish(null)).doesNotContain("language");
    }
}
