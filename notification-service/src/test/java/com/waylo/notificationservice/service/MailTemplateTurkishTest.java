package com.waylo.notificationservice.service;

import org.junit.jupiter.api.Test;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.context.Context;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class MailTemplateTurkishTest {

    private static final List<String> ASCII_FOLDED_WORDS = List.of(
            "Hesabiniz", "icin", "Sifre", "sifre", "Hos", "dogrula", "gecerli", "tarayiciniza",
            "Kullanici", "basariyla", "kayit");

    private static TemplateEngine engine() {
        ClassLoaderTemplateResolver resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/");
        resolver.setSuffix(".html");
        resolver.setTemplateMode(TemplateMode.HTML);
        resolver.setCharacterEncoding("UTF-8");
        TemplateEngine engine = new SpringTemplateEngine();
        engine.setTemplateResolver(resolver);
        return engine;
    }

    private static String render(String template) {
        Context ctx = new Context();
        ctx.setVariable("name", "Deniz");
        ctx.setVariable("year", 2026);
        ctx.setVariable("verificationLink", "https://waylo.test/verify?token=abc");
        ctx.setVariable("resetLink", "https://waylo.test/reset-password?token=abc");
        ctx.setVariable("appUrl", "https://waylo.test/");
        return engine().process(template, ctx);
    }

    @Test
    void everyMailRendersWithoutAsciiFoldedTurkish() {
        for (String template : List.of("email-verification", "password-reset", "welcome", "email-change-notice")) {
            String html = render(template);
            assertThat(html).as(template).contains("Deniz").contains("#973319");
            for (String word : ASCII_FOLDED_WORDS) {
                assertThat(html).as(template + " contains " + word).doesNotContain(word);
            }
        }
    }
}
