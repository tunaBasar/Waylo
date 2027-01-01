package com.waylo.crmservice.domain;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** D152 (4): asked the company, wrote to the customer, the case stays in the queue until the company answers. */
class SupportCaseCompanyWaitTest {

    @Test
    void staysOpenWhileTheCompanyIsAskedAndComesBackOnTop() {
        Instant t0 = Instant.parse("2027-01-01T08:00:00Z");
        SupportCase c = new SupportCase(UUID.randomUUID(), UUID.randomUUID(), null, UUID.randomUUID(), "Geç varış", t0);
        c.onMessage(SupportMessage.Role.ADMIN, t0.plusSeconds(60));
        c.askCompany(t0.plusSeconds(60));
        assertThat(c.getStatus()).isEqualTo(SupportCase.Status.OPEN);
        c.onMessage(SupportMessage.Role.ADMIN, t0.plusSeconds(120));   // writes to the customer
        assertThat(c.getStatus()).isEqualTo(SupportCase.Status.OPEN);
        Instant answered = t0.plusSeconds(3600);
        c.onMessage(SupportMessage.Role.PARTNER, answered);
        c.companyAnswered(answered);
        assertThat(c.getStatus()).isEqualTo(SupportCase.Status.OPEN);
        assertThat(c.getCompanyAskedAt()).isNull();
        assertThat(c.getUpdatedAt()).isEqualTo(answered);
        c.onMessage(SupportMessage.Role.ADMIN, answered.plusSeconds(60));   // nobody waits any more
        assertThat(c.getStatus()).isEqualTo(SupportCase.Status.ANSWERED);
    }
}
