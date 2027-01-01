package com.waylo.crmservice.domain;

import com.waylo.crmservice.exception.BusinessRuleException;
import jakarta.persistence.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 7.2/7.3 group request of a signed-in customer. Status: NEW -> IN_REVIEW -> OFFERED ->
 * ACCEPTED | DECLINED | EXPIRED; operations may send a new offer after DECLINED or EXPIRED; CLOSED from any state, terminal.
 */
@Entity
@Table(name = "group_requests")
public class GroupRequest {

    public enum Status { NEW, IN_REVIEW, OFFERED, ACCEPTED, DECLINED, EXPIRED, CLOSED }
    public enum OrganizationKind { COMPANY, SCHOOL, ASSOCIATION, PUBLIC, SPORTS, FAMILY, OTHER }
    public enum Flexibility { EXACT, FEW_DAYS, FLEXIBLE }

    @Id
    private UUID id;
    @Column(name = "customer_id", nullable = false, updatable = false)
    private UUID customerId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private Status status = Status.NEW;
    @Enumerated(EnumType.STRING)
    @Column(name = "organization_kind", nullable = false, length = 12)
    private OrganizationKind organizationKind;
    @Column(name = "organization_name", nullable = false, length = 150)
    private String organizationName;
    /** Comma separated HOTEL, BUS, FLIGHT, CAR, TOUR. */
    @Column(nullable = false, length = 60)
    private String needs;
    @Column(length = 100)
    private String origin;
    @Column(nullable = false, length = 100)
    private String destination;
    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;
    @Column(name = "end_date", nullable = false)
    private LocalDate endDate;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Flexibility flexibility = Flexibility.EXACT;
    @Column(nullable = false)
    private int adults;
    /** Comma separated ages, e.g. "4,7". */
    @Column(name = "children_ages", length = 120)
    private String childrenAges;
    @Column(name = "wheelchair_users", nullable = false)
    private int wheelchairUsers;
    @Column(name = "special_needs", length = 1000)
    private String specialNeeds;
    private Integer rooms;
    @Column(length = 100)
    private String budget;
    @Column(length = 2000)
    private String note;
    @Column(name = "contact_name", nullable = false, length = 120)
    private String contactName;
    @Column(name = "contact_phone", nullable = false, length = 20)
    private String contactPhone;
    @Column(name = "contact_email", nullable = false, length = 254)
    private String contactEmail;
    @Column(name = "internal_note", length = 4000)
    private String internalNote;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Version
    private long version;
    @Embedded
    private GroupRequestExtra extra = new GroupRequestExtra();
    /** D152 (3): steps after acceptance ticked by operations, null = not yet. */
    @Column(name = "contract_sent_at")
    private Instant contractSentAt;
    @Column(name = "deposit_received_at")
    private Instant depositReceivedAt;
    @Column(name = "confirmed_at")
    private Instant confirmedAt;

    protected GroupRequest() {}

    public GroupRequest(UUID customerId, Instant now) {
        this.id = UUID.randomUUID();
        this.customerId = customerId;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void describe(OrganizationKind kind, String orgName, String needs, String origin, String destination, LocalDate start,
                         LocalDate end, Flexibility flex, int adults, String childrenAges, int wheelchairUsers, String specialNeeds,
                         Integer rooms, String budget, String note, String contactName, String contactPhone, String contactEmail) {
        this.organizationKind = kind;
        this.organizationName = orgName;
        this.needs = needs;
        this.origin = origin;
        this.destination = destination;
        this.startDate = start;
        this.endDate = end;
        this.flexibility = flex;
        this.adults = adults;
        this.childrenAges = childrenAges;
        this.wheelchairUsers = wheelchairUsers;
        this.specialNeeds = specialNeeds;
        this.rooms = rooms;
        this.budget = budget;
        this.note = note;
        this.contactName = contactName;
        this.contactPhone = contactPhone;
        this.contactEmail = contactEmail;
    }

    public void startReview(Instant now) {
        if (status != Status.NEW) throw illegal();
        status = Status.IN_REVIEW;
        updatedAt = now;
    }

    public void offered(Instant now) {
        if (status == Status.ACCEPTED || status == Status.CLOSED) throw illegal();
        status = Status.OFFERED;
        updatedAt = now;
    }

    public void decided(Status outcome, Instant now) {
        if (status != Status.OFFERED) throw illegal();
        status = outcome;
        updatedAt = now;
    }

    public void close(Instant now) {
        if (status == Status.CLOSED) return;
        status = Status.CLOSED;
        updatedAt = now;
    }

    /** D152 (3): the hand-ticked steps; only an accepted request has them. Untick clears the day. */
    public enum Step { CONTRACT_SENT, DEPOSIT_RECEIVED, CONFIRMED }

    public void tick(Step step, boolean done, Instant now) {
        if (status != Status.ACCEPTED) throw illegal();
        Instant at = done ? now : null;
        switch (step) {
            case CONTRACT_SENT -> contractSentAt = done && contractSentAt != null ? contractSentAt : at;
            case DEPOSIT_RECEIVED -> depositReceivedAt = done && depositReceivedAt != null ? depositReceivedAt : at;
            case CONFIRMED -> confirmedAt = done && confirmedAt != null ? confirmedAt : at;
        }
        updatedAt = now;
    }

    public Instant getContractSentAt() { return contractSentAt; }
    public Instant getDepositReceivedAt() { return depositReceivedAt; }
    public Instant getConfirmedAt() { return confirmedAt; }

    public void setInternalNote(String note, Instant now) {
        this.internalNote = note;
        this.updatedAt = now;
    }

    private BusinessRuleException illegal() {
        return new BusinessRuleException("GROUP_REQUEST_STATE", "Talep bu durumdayken bu işlem yapılamaz.");
    }

    public UUID getId() { return id; }
    public UUID getCustomerId() { return customerId; }
    public Status getStatus() { return status; }
    public OrganizationKind getOrganizationKind() { return organizationKind; }
    public String getOrganizationName() { return organizationName; }
    public String getNeeds() { return needs; }
    public String getOrigin() { return origin; }
    public String getDestination() { return destination; }
    public LocalDate getStartDate() { return startDate; }
    public LocalDate getEndDate() { return endDate; }
    public Flexibility getFlexibility() { return flexibility; }
    public int getAdults() { return adults; }
    public String getChildrenAges() { return childrenAges; }
    public int getWheelchairUsers() { return wheelchairUsers; }
    public String getSpecialNeeds() { return specialNeeds; }
    public Integer getRooms() { return rooms; }
    public String getBudget() { return budget; }
    public String getNote() { return note; }
    public String getContactName() { return contactName; }
    public String getContactPhone() { return contactPhone; }
    public String getContactEmail() { return contactEmail; }
    public String getInternalNote() { return internalNote; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public GroupRequestExtra getExtra() { return extra == null ? new GroupRequestExtra() : extra; }
    public void setExtra(GroupRequestExtra extra) { this.extra = extra; }
}
