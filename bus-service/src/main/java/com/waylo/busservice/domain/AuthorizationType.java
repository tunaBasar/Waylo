package com.waylo.busservice.domain;

/**
 * Ministry of Transport authorization of a bus company (BUS-COMPLIANCE-CONTRACT.md section 2.1). Only scheduled
 * (tarifeli) carriers may sell through an agent: D1 (domestic) and B1 (international). D2/B2 are unscheduled.
 */
public enum AuthorizationType {
    D1, B1, D2, B2;

    public boolean scheduled() { return this == D1 || this == B1; }
}
