package com.waylo.paymentservice.provider.iyzico;

import com.sun.net.httpserver.HttpServer;
import com.waylo.paymentservice.provider.ProviderException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.zip.GZIPOutputStream;

import static org.junit.jupiter.api.Assertions.*;

/** The real JDK transport against a local HttpServer: plain chunked and gzip bodies, failure, 5xx. */
class IyzicoClientHttpTest {

    HttpServer server;
    IyzicoClient client;

    static void reply(com.sun.net.httpserver.HttpExchange ex, int status, String json, boolean gzip) throws IOException {
        ex.getRequestBody().readAllBytes();
        byte[] body = json.getBytes(StandardCharsets.UTF_8);
        if (gzip) {
            ByteArrayOutputStream raw = new ByteArrayOutputStream();
            try (GZIPOutputStream gz = new GZIPOutputStream(raw)) {
                gz.write(body);
            }
            body = raw.toByteArray();
            ex.getResponseHeaders().set("Content-Encoding", "gzip");
        }
        ex.getResponseHeaders().set("Content-Type", "application/json;charset=UTF-8");
        ex.sendResponseHeaders(status, 0); // chunked, like iyzico
        ex.getResponseBody().write(body);
        ex.close();
    }

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/failure", ex -> reply(ex, 200,
                "{\"status\":\"failure\",\"errorCode\":\"2001\",\"errorMessage\":\"Alt üye işyeri bulunamadı, lütfen kontrol ediniz\"}", false));
        server.createContext("/success", ex -> reply(ex, 200, "{\"status\":\"success\",\"binNumber\":\"554960\",\"bankName\":\"Garanti Bankası\"}", false));
        server.createContext("/gzip", ex -> reply(ex, 200, "{\"status\":\"success\",\"cardFamily\":\"Bonus Ödeme\"}", true));
        server.createContext("/down", ex -> reply(ex, 500, "{}", false));
        server.start();
        IyzicoSettings settings = new IyzicoSettings("sandbox-a", "sandbox-b",
                "http://127.0.0.1:" + server.getAddress().getPort(), false, null);
        client = new IyzicoClient(settings, IyzicoClient.httpTransport(), () -> "123");
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void failureMessageIsPassedThroughVerbatim() {
        ProviderException e = assertThrows(ProviderException.class,
                () -> client.post("/failure", Map.of("conversationId", "c1")));
        assertEquals("Alt üye işyeri bulunamadı, lütfen kontrol ediniz", e.getMessage());
        assertEquals("2001", e.getCode());
        assertFalse(e.unavailable());
    }

    @Test
    void plainChunkedSuccessIsRead() {
        JsonNode node = client.post("/success", Map.of("binNumber", "554960"));
        assertEquals("success", IyzicoClient.text(node, "status"));
        assertEquals("Garanti Bankası", IyzicoClient.text(node, "bankName"));
    }

    @Test
    void gzipBodyIsDecompressed() {
        JsonNode node = client.post("/gzip", Map.of("binNumber", "554960"));
        assertEquals("Bonus Ödeme", IyzicoClient.text(node, "cardFamily"));
    }

    @Test
    void serverErrorIsUnavailable() {
        ProviderException e = assertThrows(ProviderException.class, () -> client.post("/down", Map.of()));
        assertTrue(e.unavailable());
    }

    @Test
    void unreachableIsUnavailable() {
        server.stop(0);
        ProviderException e = assertThrows(ProviderException.class, () -> client.post("/success", Map.of()));
        assertTrue(e.unavailable());
    }
}
