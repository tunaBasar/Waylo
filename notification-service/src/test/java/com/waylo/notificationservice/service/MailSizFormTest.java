package com.waylo.notificationservice.service;

import org.junit.jupiter.api.Test;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** PERSONA-FIXES 12.4: every HTML mail speaks as "siz", no space before "," or "!" after the name, new slogan. */
class MailSizFormTest {

    private static final List<String> SEN_FORMS = List.of(
            "Hesabını ", "hesabın ", "Hoş geldin ", "Hoş geldin<", "Seyahatini paketle", "Şifreni ", "sen yapmadıysan",
            "yok sayabilirsin", "tarayıcına", "kayıt olduğun ", "dokun:", "adresin doğrulandı", "kullanabilirsin:",
            "paylaşma.", "belirleyebilirsin:", "şifreni ", "iletişime geç.", "bu kodu gir:");

    private static String render(String template) {
        ClassLoaderTemplateResolver resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/");
        resolver.setSuffix(".html");
        resolver.setTemplateMode(TemplateMode.HTML);
        resolver.setCharacterEncoding("UTF-8");
        TemplateEngine engine = new SpringTemplateEngine();
        engine.setTemplateResolver(resolver);
        Context ctx = new Context();
        ctx.setVariable("name", " Deniz Kara ");
        ctx.setVariable("year", 2026);
        ctx.setVariable("intro", "Hesabınızı etkinleştirmek için bu kodu girin:");
        ctx.setVariable("code", "123 456");
        ctx.setVariable("verificationLink", "https://waylo.test/verify?token=abc");
        ctx.setVariable("resetLink", "https://waylo.test/reset-password?token=abc");
        ctx.setVariable("appUrl", "https://waylo.test/");
        return engine.process(template, ctx);
    }

    @Test
    void everyTemplateUsesSizAndTheNewSlogan() {
        for (String t : List.of("email-verification", "email-code", "password-reset", "welcome", "email-change-notice")) {
            String html = render(t);
            for (String sen : SEN_FORMS) assertThat(html).as(t + " has " + sen).doesNotContain(sen);
            assertThat(html).as(t).doesNotContain("Kara ,").doesNotContain("Kara !").doesNotContain(" Deniz Kara  ");
        }
        assertThat(render("email-code")).contains("Seyahatinizi paketleyin").contains("Merhaba Deniz Kara,")
                .contains("Kodu kimseyle paylaşmayın.");
        assertThat(render("welcome")).contains("Hoş geldiniz Deniz Kara!").contains("hesabınız hazır");
        assertThat(render("password-reset")).contains("Şifrenizi sıfırlamak için");
    }
}
