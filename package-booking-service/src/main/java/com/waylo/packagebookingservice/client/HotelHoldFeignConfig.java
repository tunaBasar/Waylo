package com.waylo.packagebookingservice.client;

import com.waylo.packagebookingservice.exception.HotelRejectedException;
import com.waylo.packagebookingservice.exception.HotelUnavailableException;
import feign.codec.ErrorDecoder;
import org.springframework.context.annotation.Bean;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;

public class HotelHoldFeignConfig {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    @Bean
    public ErrorDecoder hotelHoldErrorDecoder() {
        return (methodKey, response) -> decode(response.status(), readBody(response));
    }

    /**
     * 404, 409 and 422 are business answers from hotel-service (409: the hold or room is gone, PERSONA-FIXES-CONTRACT 7.1
     * turns it into CART_ITEM_EXPIRED at checkout). Everything else (401 bad token, 5xx) is treated as unavailable.
     */
    static RuntimeException decode(int status, String body) {
        if (status == 404 || status == 409 || status == 422) {
            String code = status == 404 ? "NOT_FOUND" : status == 409 ? "HOLD_CONFLICT" : "BUSINESS_RULE_VIOLATION";
            String message = "Hotel service rejected the request";
            try {
                JsonNode node = MAPPER.readTree(body);
                if (node.hasNonNull("error")) code = node.get("error").asString();
                if (node.hasNonNull("message")) message = node.get("message").asString();
            } catch (RuntimeException ignored) {
                // keep defaults
            }
            return new HotelRejectedException(status, code, message);
        }
        return new HotelUnavailableException("Hotel service returned HTTP " + status);
    }

    private static String readBody(feign.Response response) {
        try {
            if (response.body() == null) return "";
            return new String(response.body().asInputStream().readAllBytes(), StandardCharsets.UTF_8);
        } catch (java.io.IOException e) {
            return "";
        }
    }
}
