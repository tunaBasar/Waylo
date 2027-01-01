package com.waylo.crmservice.repository;

import com.waylo.crmservice.domain.GroupRequestMessage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface GroupRequestMessageRepository extends JpaRepository<GroupRequestMessage, UUID> {
    List<GroupRequestMessage> findByRequestIdOrderByCreatedAtAsc(UUID requestId);

    long countByRequestIdAndAuthorRole(UUID requestId, GroupRequestMessage.Role role);

    /** The last message of every request whose last message is the customer's (waiting for operations). */
    @Query("select m from GroupRequestMessage m where m.authorRole = com.waylo.crmservice.domain.GroupRequestMessage.Role.CUSTOMER"
            + " and m.createdAt = (select max(m2.createdAt) from GroupRequestMessage m2 where m2.requestId = m.requestId)")
    List<GroupRequestMessage> findCustomerLast();
}
