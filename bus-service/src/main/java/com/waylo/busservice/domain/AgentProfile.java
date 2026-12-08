package com.waylo.busservice.domain;

import jakarta.persistence.*;

import java.util.UUID;
import java.util.stream.Stream;

/** Waylo's own agent identity printed on bus tickets (BUS-COMPLIANCE-CONTRACT.md section 1). Single row, id 1. */
@Entity
@Table(name = "agent_profile")
public class AgentProfile extends Audited {
    public static final short SINGLETON_ID = 1;

    @Id public Short id;
    @Column(name = "trade_name") public String tradeName;
    public String address;
    @Column(name = "authorization_number") public String authorizationNumber;
    @Column(name = "tax_office") public String taxOffice;
    @Column(name = "tax_number") public String taxNumber;
    @Column(name = "mersis_number") public String mersisNumber;
    public String phone;
    public String email;
    @Column(name = "updated_by") public UUID updatedBy;
    @Version public Long version;

    /** Every field is needed on the ticket or the checkout line; one blank value closes bus sales. */
    public boolean complete() {
        return Stream.of(tradeName, address, authorizationNumber, taxOffice, taxNumber, mersisNumber, phone, email)
                .allMatch(v -> v != null && !v.isBlank());
    }
}
