package com.waylo.apigateway;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.cloud.gateway.route.RouteDefinition;
import org.springframework.cloud.gateway.route.RouteDefinitionLocator;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Flux;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * PERSONA-FIXES 14.1 with a real slow upstream: the real application.yml (default filters incl. Retry, httpclient
 * block) with only the timeout shortened to 1 s. The test routes sit on public paths (/api/hotels/t, /api/auth/t), they get the same default filters.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.cloud.config.enabled=false",
        "spring.cloud.config.import-check.enabled=false",
        "spring.config.import=",
        "eureka.client.enabled=false",
        "spring.cloud.discovery.enabled=false",
        "waylo.jwt.secret=0123456789abcdef0123456789abcdef0123456789abcdef",
        "spring.cloud.gateway.server.webflux.httpclient.response-timeout=1s",
        "spring.cloud.gateway.server.webflux.httpclient.connect-timeout=1000"
})
@Import(ResponseTimeoutTest.Routes.class)
class ResponseTimeoutTest {

    static HttpServer upstream;
    static final AtomicInteger slowCalls = new AtomicInteger();
    static final AtomicInteger fastCalls = new AtomicInteger();

    @BeforeAll
    static void startUpstream() throws IOException {
        upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        upstream.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
        upstream.createContext("/slow", ex -> {
            slowCalls.incrementAndGet();
            try {
                Thread.sleep(4000);
                ex.sendResponseHeaders(200, -1);
            } catch (Exception ignored) {
            } finally {
                ex.close();
            }
        });
        upstream.createContext("/fast", ex -> {
            fastCalls.incrementAndGet();
            byte[] body = "{\"ok\":true}".getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", "application/json");
            ex.sendResponseHeaders(200, body.length);
            ex.getResponseBody().write(body);
            ex.close();
        });
        upstream.start();
    }

    @AfterAll
    static void stopUpstream() {
        upstream.stop(0);
    }

    @TestConfiguration
    static class Routes {
        @Bean
        RouteDefinitionLocator timeoutTestRoutes() {
            RouteDefinition def = new RouteDefinition();
            def.setId("timeout-test");
            def.setOrder(-100);
            def.setUri(URI.create("http://127.0.0.1:" + upstream.getAddress().getPort()));
            def.setPredicates(List.of(new org.springframework.cloud.gateway.handler.predicate.PredicateDefinition("Path=/api/hotels/t/**,/api/auth/t/**")));
            def.setFilters(List.of(new org.springframework.cloud.gateway.filter.FilterDefinition("RewritePath=/api/(hotels|auth)/t/(?<rest>.*), /${rest}")));
            return () -> Flux.just(def);
        }
    }

    @LocalServerPort
    int port;

    @Autowired
    org.springframework.boot.web.server.context.WebServerApplicationContext ctx;

    private WebClient client() {
        return WebClient.builder().baseUrl("http://127.0.0.1:" + port).build();
    }

    private record Answer(int status, String body) {}

    private Answer call(String method, String path) {
        return client().method(org.springframework.http.HttpMethod.valueOf(method)).uri(path)
                .exchangeToMono(r -> r.bodyToMono(String.class).defaultIfEmpty("")
                        .map(b -> new Answer(r.statusCode().value(), b)))
                .block(java.time.Duration.ofSeconds(20));
    }

    @Test
    void silentUpstreamEndsIn504JsonAfterTheConfiguredTime_andIsNotRepeated() {
        slowCalls.set(0);
        long start = System.nanoTime();
        Answer a = call("GET", "/api/hotels/t/slow");
        long ms = (System.nanoTime() - start) / 1_000_000;

        assertThat(a.status()).isEqualTo(504);
        assertThat(ms).isBetween(800L, 3500L);
        assertThat(a.body()).startsWith("{").contains("504");
        // 14.1: no English "message" in the default error body, clients show their own text
        assertThat(a.body()).doesNotContain("\"message\"");
        // the Retry filter (connect failures only) did not repeat it
        assertThat(slowCalls.get()).isEqualTo(1);
    }

    @Test
    void postIsNeverRepeated() throws Exception {
        slowCalls.set(0);
        Answer a = call("POST", "/api/auth/t/slow");
        Thread.sleep(1500);
        assertThat(a.status()).isEqualTo(504);
        assertThat(slowCalls.get()).isEqualTo(1);
    }

    @Test
    void fastUpstreamIsUntouched() {
        fastCalls.set(0);
        Answer a = call("GET", "/api/hotels/t/fast");
        assertThat(a.status()).isEqualTo(200);
        assertThat(a.body()).isEqualTo("{\"ok\":true}");
        assertThat(fastCalls.get()).isEqualTo(1);
    }
}
