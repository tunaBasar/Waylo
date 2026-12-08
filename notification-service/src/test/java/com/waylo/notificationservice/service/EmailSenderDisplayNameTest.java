package com.waylo.notificationservice.service;

import jakarta.mail.Address;
import jakarta.mail.Session;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;
import org.thymeleaf.TemplateEngine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** D84: every mail goes out as "Waylo <address>". */
class EmailSenderDisplayNameTest {

    @Test
    void builtMessageHasWayloDisplayNameAndConfiguredAddress() throws Exception {
        JavaMailSender sender = mock(JavaMailSender.class);
        MimeMessage message = new MimeMessage((Session) null);
        when(sender.createMimeMessage()).thenReturn(message);
        EmailServiceImpl service = new EmailServiceImpl(sender, mock(TemplateEngine.class));
        ReflectionTestUtils.setField(service, "fromEmail", "noreply@waylo.com");
        ReflectionTestUtils.setField(service, "fromName", "Waylo");
        ReflectionTestUtils.setField(service, "suppressedDomains", "example.com");

        service.sendGenericEmail("user@gmail.com", "Konu", "<p>x</p>");

        Address[] from = message.getFrom();
        assertThat(from).hasSize(1);
        InternetAddress a = (InternetAddress) from[0];
        assertThat(a.getPersonal()).isEqualTo("Waylo");
        assertThat(a.getAddress()).isEqualTo("noreply@waylo.com");
        assertThat(a.toString()).isEqualTo("Waylo <noreply@waylo.com>");
    }
}
