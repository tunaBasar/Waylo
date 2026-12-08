package com.waylo.flightseatinventoryservice.supplier.duffel;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Offline Duffel: answers by "METHOD path-prefix" with recorded JSON from src/test/resources/duffel. */
class FakeDuffelTransport implements DuffelTransport {

    record Call(String method, String path, String body) {}

    final List<Call> calls = new ArrayList<>();
    private final Map<String, Deque<Object>> answers = new LinkedHashMap<>();

    /** Queue a recorded answer (status, fixture file) for the first route whose key prefixes "METHOD path". */
    FakeDuffelTransport on(String methodAndPathPrefix, int status, String fixture) {
        answers.computeIfAbsent(methodAndPathPrefix, k -> new ArrayDeque<>()).add(new Response(status, fixture(fixture)));
        return this;
    }

    /** Queue a timeout (status 0) for the route. */
    FakeDuffelTransport timeout(String methodAndPathPrefix) {
        answers.computeIfAbsent(methodAndPathPrefix, k -> new ArrayDeque<>())
                .add(new DuffelApiException(0, "timeout", "timeout", "timeout", null));
        return this;
    }

    @Override
    public Response send(String method, String pathAndQuery, String jsonBody) {
        calls.add(new Call(method, pathAndQuery, jsonBody));
        String key = method + " " + pathAndQuery;
        for (Map.Entry<String, Deque<Object>> e : answers.entrySet()) {
            if (key.startsWith(e.getKey()) && !e.getValue().isEmpty()) {
                Object a = e.getValue().size() > 1 ? e.getValue().poll() : e.getValue().peek();
                if (a instanceof DuffelApiException ex) throw ex;
                return (Response) a;
            }
        }
        throw new AssertionError("Unexpected Duffel call: " + key);
    }

    long count(String methodAndPathPrefix) {
        return calls.stream().filter(c -> (c.method() + " " + c.path()).startsWith(methodAndPathPrefix)).count();
    }

    static String fixture(String name) {
        try (InputStream in = FakeDuffelTransport.class.getResourceAsStream("/duffel/" + name)) {
            if (in == null) throw new IllegalArgumentException("missing fixture " + name);
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
