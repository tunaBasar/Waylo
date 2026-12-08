package com.waylo.flightseatinventoryservice.supplier.duffel;

import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * DUFFEL-ADAPTER-CONTRACT.md section 1: the Duffel beans exist only when waylo.flight.paid-supplier.enabled is true
 * (default) and the access token is not blank. With the adapter off every endpoint stays INTERNAL only.
 */
public class DuffelEnabledCondition implements Condition {

    @Override
    public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
        var env = context.getEnvironment();
        boolean enabled = env.getProperty("waylo.flight.paid-supplier.enabled", Boolean.class, true);
        String token = env.getProperty("waylo.flight.duffel.access-token", "");
        return enabled && !token.isBlank();
    }
}
