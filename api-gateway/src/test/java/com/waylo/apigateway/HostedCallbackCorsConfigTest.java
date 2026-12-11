package com.waylo.apigateway;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * IYZICO-CONTRACT 3.1: iyzico's payment page sends the browser back with a form POST from its own origin (or "null").
 * The callback needs its own CORS entry that accepts any origin, declared above '[/**]' (the first matching pattern
 * wins); otherwise the gateway answers the return with an empty 403 (found on the 11.12 phone test).
 */
class HostedCallbackCorsConfigTest {

    @Test
    void callbackCorsEntryAcceptsAnyOriginAndPrecedesTheCatchAll() throws Exception {
        List<String> lines = Files.readAllLines(Path.of("src/main/resources/application.yml"));
        int callback = lines.indexOf("              '[/api/payments/hosted/callback]':");
        int all = lines.indexOf("              '[/**]':");
        assertThat(callback).as("callback CORS entry").isPositive();
        assertThat(all).as("catch-all CORS entry").isGreaterThan(callback);
        String block = String.join("\n", lines.subList(callback, all));
        assertThat(block).contains("allowed-origins: \"*\"");
        assertThat(block).contains("- POST");
        assertThat(block).contains("allow-credentials: false");
        assertThat(block).doesNotContain("- GET");
    }
}
