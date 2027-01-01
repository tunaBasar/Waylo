package com.waylo.packagebookingservice.specialrequest;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** SPECIAL-REQUESTS-CONTRACT.md 1: the special request and further guest names of one HOTEL, CAR, BUS or TOUR order item. */
@Entity
@Table(name = "order_item_special_requests")
public class SpecialRequest {

    public enum Status { OPEN, ACCEPTED, DECLINED }

    @Id @Column(name = "order_item_id") public UUID orderItemId;
    @Column(name = "order_id", nullable = false, updatable = false) public UUID orderId;
    @Column(name = "customer_id", nullable = false, updatable = false) public UUID customerId;
    @Column(name = "supplier_organization_id", updatable = false) public UUID supplierOrganizationId;
    @Column(nullable = false, updatable = false) public String vertical;
    /** May contain health data (KVKK m.6): never logged, erased by {@link SpecialRequestEraseJob}. */
    @Column(name = "request_text") public String text;
    @Column(name = "guest_names_json") public String guestNamesJson;
    @jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING) public Status status;
    @Column(name = "answer_note") public String answerNote;
    @Column(name = "edit_count", nullable = false) public int editCount;
    @Column(name = "created_at", nullable = false, updatable = false) public Instant createdAt;
    @Column(name = "updated_at", nullable = false) public Instant updatedAt;
    @Column(name = "answered_at") public Instant answeredAt;
    @Column(name = "erased_at") public Instant erasedAt;
    /** Section 4.1: last change of the guest names after payment, null when none. */
    @Column(name = "names_changed_at") public Instant namesChangedAt;

    @Override
    public String toString() { // never the text or the names
        return "SpecialRequest[" + orderItemId + ", " + status + "]";
    }
}
