package com.waylo.notificationservice.service;

import org.junit.jupiter.api.Test;
import org.springframework.web.util.HtmlUtils;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 10.1: every mail uses the site look (one shared layout), the text does not change, no old brown colour is left,
 * user data stays escaped. Writes one HTML file per mail to /tmp/waylo-mail-preview/ for the eyes (never into git).
 */
class MailLayoutTest {

    static final List<String> OLD_COLOURS = List.of("#973319", "#57423d", "#241916", "#faf7f2", "#d9c9be");
    static final List<String> TEMPLATES = List.of(
            "email-verification", "password-reset", "welcome", "email-change-notice", "email-code");

    static TemplateEngine engine() {
        ClassLoaderTemplateResolver resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/");
        resolver.setSuffix(".html");
        resolver.setTemplateMode(TemplateMode.HTML);
        resolver.setCharacterEncoding("UTF-8");
        SpringTemplateEngine engine = new SpringTemplateEngine();
        engine.setTemplateResolver(resolver);
        return engine;
    }

    static Context context(String name) {
        Context ctx = new Context();
        ctx.setVariable("name", name);
        ctx.setVariable("year", 2026);
        ctx.setVariable("verificationLink", "https://waylo.test/verify?token=abc");
        ctx.setVariable("resetLink", "https://waylo.test/reset-password?token=abc");
        ctx.setVariable("appUrl", "https://waylo.test/");
        ctx.setVariable("intro", "Hesabınızı etkinleştirmek için bu kodu girin:");
        ctx.setVariable("code", "123 456");
        return ctx;
    }

    static Map<String, String> renderAll() {
        TemplateEngine engine = engine();
        Map<String, String> out = new LinkedHashMap<>();
        for (String t : TEMPLATES) out.put(t, engine.process(t, context("Deniz")));
        out.put("generic-bildirim", new EmailServiceImpl(null, engine).wrapFragment(
                "<p>Siparişiniz onaylandı.<br>İyi yolculuklar.</p>"));
        out.put("generic-siparis", new EmailServiceImpl(null, engine).wrapFragment(
                "<p>Siparişiniz hazır.</p><ul><li>Otel: 2 gece, Antalya</li><li>Otobüs: İstanbul - Ankara</li></ul>"
                        + "<p>Ayrıntılar için <a href=\"https://waylo.test/orders/1\">siparişinizi açın</a>.</p>"));
        return out;
    }

    /** Visible text only: no tags, no style block, entities decoded, whitespace collapsed. */
    static String plainText(String html) {
        String s = html.replaceAll("(?s)<!--.*?-->", " ")
                .replaceAll("(?s)<style.*?</style>", " ")
                .replaceAll("(?s)<head.*?</head>", " ")
                .replaceAll("<[^>]+>", " ");
        return HtmlUtils.htmlUnescape(s).replaceAll("\\s+", " ").trim();
    }

    @Test
    void textOfEveryMailStaysTheSame() throws Exception {
        Map<String, String> all = renderAll();
        for (String t : TEMPLATES) {
            String expected = new String(getClass().getResourceAsStream("/mail-baseline/" + t + ".txt").readAllBytes(),
                    StandardCharsets.UTF_8).trim();
            assertThat(plainText(all.get(t))).as(t).isEqualTo(expected);
        }
        assertThat(all.get("generic-siparis").toLowerCase()).contains(".wl-text a").contains("#5eead4");
        String generic = plainText(all.get("generic-bildirim"));
        assertThat(generic).contains("Siparişiniz onaylandı. İyi yolculuklar.");
    }

    @Test
    void noOldColourAndNoScriptOrWebFontFileInAnyMail() {
        for (var e : renderAll().entrySet()) {
            String html = e.getValue().toLowerCase();
            for (String c : OLD_COLOURS) assertThat(html).as(e.getKey() + " " + c).doesNotContain(c);
            assertThat(html).as(e.getKey()).doesNotContain("<script").doesNotContain("@font-face")
                    .doesNotContain("fonts.googleapis").doesNotContain("@import");
            assertThat(html).as(e.getKey()).contains("#0f766e").contains("#1b1f24").contains("#f4f5f7")
                    .contains("fira sans").contains("width=\"600\"").contains("prefers-color-scheme: dark")
                    .contains("<table");
        }
    }

    @Test
    void userDataStaysEscaped() {
        Context ctx = context("<script>alert(1)</script>");
        String html = engine().process("welcome", ctx);
        assertThat(html).doesNotContain("<script>alert(1)</script>").contains("&lt;script&gt;");
        String generic = new EmailServiceImpl(null, engine()).wrapFragment("<p>" + "&lt;b&gt;x&lt;/b&gt;" + "</p>");
        assertThat(generic).contains("&lt;b&gt;x&lt;/b&gt;").doesNotContain("<b>x");
    }

    @Test
    void wholeDocumentsAreNotWrappedTwice() {
        String doc = "<!DOCTYPE html><html><body>x</body></html>";
        assertThat(new EmailServiceImpl(null, engine()).wrapFragment(doc)).isEqualTo(doc);
    }

    @Test
    void writesPreviewFiles() throws Exception {
        Path dir = Path.of("/tmp/waylo-mail-preview");
        Files.createDirectories(dir);
        for (var e : renderAll().entrySet()) {
            Files.writeString(dir.resolve(e.getKey() + ".html"), e.getValue(), StandardCharsets.UTF_8);
        }
        assertThat(Files.list(dir).count()).isGreaterThanOrEqualTo(Set.of("x").size() + TEMPLATES.size());
    }

    /** One-off helper: run with MAIL_BASELINE_DUMP=1 on the OLD templates to create the baseline texts. */
    @Test
    void dumpBaselineWhenAsked() throws Exception {
        if (!"1".equals(System.getenv("MAIL_BASELINE_DUMP"))) return;
        TemplateEngine engine = engine();
        Path dir = Path.of("src/test/resources/mail-baseline");
        for (String t : TEMPLATES) {
            Files.writeString(dir.resolve(t + ".txt"), plainText(engine.process(t, context("Deniz"))) + "\n");
        }
    }
}
