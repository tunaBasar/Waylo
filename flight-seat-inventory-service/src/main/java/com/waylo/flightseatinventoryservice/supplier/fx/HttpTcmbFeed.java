package com.waylo.flightseatinventoryservice.supplier.fx;

import com.waylo.flightseatinventoryservice.supplier.duffel.DuffelEnabledCondition;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/**
 * GET https://www.tcmb.gov.tr/kurlar/today.xml (DUFFEL-ADAPTER-CONTRACT.md 2.4) with the plain JDK client: the bytes go to
 * the parser untouched so the XML's own encoding is used (fox 08.12: the RestClient path failed live). Only with Duffel on.
 */
@Component
@Conditional(DuffelEnabledCondition.class)
public class HttpTcmbFeed implements TcmbFeed {

    static final URI URL = URI.create("https://www.tcmb.gov.tr/kurlar/today.xml");

    private final HttpClient client;

    public HttpTcmbFeed() {
        this.client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    @Override
    public byte[] fetchTodayXml() {
        HttpRequest request = HttpRequest.newBuilder(URL)
                .timeout(Duration.ofSeconds(10))
                .header("User-Agent", "Waylo/1.0")
                .header("Accept", "application/xml, text/xml")
                .GET()
                .build();
        try {
            HttpResponse<byte[]> r = client.send(request, HttpResponse.BodyHandlers.ofByteArray());
            if (r.statusCode() != 200) {
                throw new IllegalStateException("TCMB today.xml answered HTTP " + r.statusCode());
            }
            return r.body();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("TCMB fetch interrupted", e);
        }
    }
}
