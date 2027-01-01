package com.waylo.notificationservice.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.waylo.notificationservice.listener.AuthEventListener;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.IContext;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** D72: code mails (no link, code spaced, 15 minutes) and the listener routing of the *_CODE auth events. */
class EmailCodeMailTest {

    @ParameterizedTest
    @CsvSource({
            "VERIFICATION_CODE, VERIFY_EMAIL",
            "PASSWORD_RESET_CODE, RESET_PASSWORD",
            "EMAIL_CHANGE_CODE, CHANGE_EMAIL"
    })
    void listenerRoutesCodeEventsToSendEmailCode(String eventType, String purpose) {
        EmailService email = mock(EmailService.class);
        AuthEventListener listener = new AuthEventListener(email, new ObjectMapper().findAndRegisterModules(),
                mock(ProcessedEventRepository.class), Duration.ofHours(24), org.mockito.Mockito.mock(com.waylo.notificationservice.service.ClosedAccountCleaner.class));

        listener.handleAuthEvent("{\"eventType\":\"" + eventType + "\",\"userId\":\"" + UUID.randomUUID()
                + "\",\"eventId\":\"" + UUID.randomUUID() + "\",\"occurredAt\":\"" + Instant.now()
                + "\",\"email\":\"a@b.com\",\"name\":\"A B\",\"token\":\"123456\"}");

        verify(email).sendEmailCode("a@b.com", "A B", purpose, "123456", null);
        verify(email, never()).sendVerificationEmail(anyString(), anyString(), anyString(), any());
        verify(email, never()).sendPasswordResetEmail(anyString(), anyString(), anyString(), any());
    }

    @Test
    void codeMailUsesTheCodeTemplateWithSpacedCodeAndNoLink() throws Exception {
        JavaMailSender sender = mock(JavaMailSender.class);
        TemplateEngine engine = mock(TemplateEngine.class);
        EmailServiceImpl service = new EmailServiceImpl(sender, engine);
        ReflectionTestUtils.setField(service, "fromEmail", "sender@waylo.com");
        ReflectionTestUtils.setField(service, "fromName", "Waylo");
        ReflectionTestUtils.setField(service, "suppressedDomains", "example.com");
        ReflectionTestUtils.setField(service, "appBaseUrl", "http://localhost:3000");
        when(engine.process(anyString(), any(IContext.class))).thenReturn("<p>x</p>");
        when(sender.createMimeMessage()).thenReturn(mock(MimeMessage.class));

        service.sendEmailCode("user@gmail.com", "Ada", "RESET_PASSWORD", "042917");

        ArgumentCaptor<IContext> ctx = ArgumentCaptor.forClass(IContext.class);
        verify(engine).process(eq("email-code"), ctx.capture());
        assertThat(ctx.getValue().getVariable("code")).isEqualTo("042 917");
        assertThat(ctx.getValue().getVariableNames()).noneMatch(n -> n.toLowerCase().contains("link"));
        verify(sender).send(any(MimeMessage.class));
    }

    @Test
    void templateSaysFifteenMinutesAndHasNoLink() throws Exception {
        try (var in = getClass().getResourceAsStream("/templates/email-code.html")) {
            String html = new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
            assertThat(html).contains("15 dakika geçerli");
            assertThat(html).doesNotContain("href");
        }
    }
}
