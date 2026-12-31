package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.exception.BusinessRuleException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * DECISIONS-3112 6.4: before a whole-order intent, package-booking says whether the payer accepted the order documents and
 * whether {@code waylo.legal.require-acceptance} is on there (default off while the texts are drafts). Only "required and not
 * accepted" refuses (422 LEGAL_ACCEPTANCE_REQUIRED). When the check cannot be made the payment goes on and the miss is logged:
 * the switch lives in package-booking and is off by default, the clients always ask.
 */
@Component
public class LegalAcceptanceGuard {

    private static final Logger log = LoggerFactory.getLogger(LegalAcceptanceGuard.class);
    public static final String REQUIRED_CODE = "LEGAL_ACCEPTANCE_REQUIRED";

    private final OrderClient orderClient;

    public LegalAcceptanceGuard(OrderClient orderClient) {
        this.orderClient = orderClient;
    }

    public void check(UUID userId, UUID orderId) {
        OrderClient.LegalAcceptanceDto dto;
        try {
            var env = orderClient.legalAcceptance(orderId, userId);
            dto = env == null ? null : env.data();
        } catch (RuntimeException e) {
            log.warn("Legal acceptance check failed for order {}: {}", orderId, e.toString());
            return;
        }
        if (dto != null && dto.required() && !dto.accepted()) {
            throw new BusinessRuleException(REQUIRED_CODE,
                    "The pre-information form and the distance sales contract must be accepted before paying");
        }
    }
}
