package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicReference;
import java.util.zip.GZIPOutputStream;

import static org.junit.jupiter.api.Assertions.*;

/** The real JDK transport against a local HttpServer: gzip and plain bodies, per-call timeouts. */
class DuffelHttpTransportTest {

    HttpServer server;
    DuffelHttpTransport transport;
    AtomicReference<String> acceptEncoding = new AtomicReference<>();
    AtomicReference<String> receivedBody = new AtomicReference<>();

    static byte[] gzip(String s) throws IOException {
        ByteArrayOutputStream raw = new ByteArrayOutputStream();
        try (GZIPOutputStream gz = new GZIPOutputStream(raw)) {
            gz.write(s.getBytes(StandardCharsets.UTF_8));
        }
        return raw.toByteArray();
    }

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/gzip", ex -> {
            acceptEncoding.set(ex.getRequestHeaders().getFirst("Accept-Encoding"));
            byte[] body = gzip("{\"data\":{\"name\":\"Çağlar\"}}");
            ex.getResponseHeaders().set("Content-Encoding", "gzip");
            ex.sendResponseHeaders(200, body.length);
            ex.getResponseBody().write(body);
            ex.close();
        });
        server.createContext("/plain", ex -> {
            receivedBody.set(new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] body = "{\"data\":{\"name\":\"Öztürk\"}}".getBytes(StandardCharsets.UTF_8);
            ex.sendResponseHeaders(201, 0); // chunked, no Content-Encoding
            ex.getResponseBody().write(body);
            ex.close();
        });
        server.start();
        transport = new DuffelHttpTransport("duffel_test_x", "http://127.0.0.1:" + server.getAddress().getPort(), 15000, false);
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void gzipBodyIsDecompressed() {
        DuffelTransport.Response r = transport.send("GET", "/gzip", null);
        assertEquals(200, r.status());
        assertEquals("{\"data\":{\"name\":\"Çağlar\"}}", r.body());
        assertEquals("gzip", acceptEncoding.get());
    }

    @Test
    void plainChunkedBodyIsReadAsIs() {
        DuffelTransport.Response r = transport.send("POST", "/plain", "{\"data\":\"ü\"}");
        assertEquals(201, r.status());
        assertEquals("{\"data\":{\"name\":\"Öztürk\"}}", r.body());
        assertEquals("{\"data\":\"ü\"}", receivedBody.get());
    }

    @Test
    void gzipMagicBytesWithoutHeaderAreDecompressed() throws IOException {
        assertEquals("{}", DuffelHttpTransport.readBody(gzip("{}"), null));
        assertEquals("{}", DuffelHttpTransport.readBody("{}".getBytes(StandardCharsets.UTF_8), null));
        assertEquals("", DuffelHttpTransport.readBody(new byte[0], "gzip"));
    }

    @Test
    void orderPaymentAndCancellationConfirmGetNinetySeconds() {
        assertEquals(Duration.ofSeconds(90), transport.request("POST", "/air/orders", "{}").timeout().orElseThrow());
        assertEquals(Duration.ofSeconds(90), transport.request("POST", "/air/payments", "{}").timeout().orElseThrow());
        assertEquals(Duration.ofSeconds(90),
                transport.request("POST", "/air/order_cancellations/ore_1/actions/confirm", null).timeout().orElseThrow());
        assertEquals(Duration.ofMillis(15000), transport.request("GET", "/air/orders/ord_1", null).timeout().orElseThrow());
        assertEquals(Duration.ofMillis(15000),
                transport.request("POST", "/air/offer_requests?return_offers=true", "{}").timeout().orElseThrow());
        assertEquals(Duration.ofMillis(15000), transport.request("POST", "/air/order_cancellations", "{}").timeout().orElseThrow());
    }

    @Test
    void unreachableServerIsATimeout() {
        server.stop(0);
        DuffelApiException e = assertThrows(DuffelApiException.class, () -> transport.send("GET", "/gzip", null));
        assertFalse(e.getMessage().contains("duffel_test_x"), "the token is never in a message");
    }
}
