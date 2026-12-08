package com.waylo.packagebookingservice.client;

import com.waylo.packagebookingservice.exception.BusinessRuleException;
import feign.Request;
import feign.codec.ErrorDecoder;
import org.springframework.context.annotation.Bean;

import java.util.concurrent.TimeUnit;

/**
 * LOYALTY-CONTRACT.md 3: crm's 422/409 answers (LOYALTY_CAP, LOYALTY_STEP, LOYALTY_INSUFFICIENT, LOYALTY_CURRENCY,
 * LOYALTY_HOLD_CONFLICT) reach the customer as business errors with crm's Turkish text; 400 too. Anything else means the
 * loyalty ledger is unavailable: the order with points fails (503), an order without points never calls crm.
 */
public class LoyaltyFeignConfig {

    @Bean
    public Request.Options loyaltyRequestOptions() {
        return new Request.Options(1, TimeUnit.SECONDS, 3, TimeUnit.SECONDS, true);
    }

    @Bean
    public ErrorDecoder loyaltyErrorDecoder() {
        return (methodKey, response) -> {
            RuntimeException e = PricingFeignConfig.decode(response.status() == 400 ? 422 : response.status(), readBody(response));
            if (e instanceof BusinessRuleException) return e;
            return new com.waylo.packagebookingservice.exception.PricingUnavailableException("Loyalty service returned HTTP " + response.status());
        };
    }

    private static String readBody(feign.Response response) {
        try {
            if (response.body() == null) return "";
            return new String(response.body().asInputStream().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        } catch (java.io.IOException e) {
            return "";
        }
    }
}
