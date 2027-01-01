package com.waylo.packagebookingservice.specialrequest;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface SpecialRequestRepository extends JpaRepository<SpecialRequest, UUID> {

    List<SpecialRequest> findByOrderId(UUID orderId);

    List<SpecialRequest> findByOrderItemIdIn(Collection<UUID> orderItemIds);

    /** Rows of paid orders (CONFIRMED) of one organization, newest first; status null = all. */
    @Query("""
            select s from SpecialRequest s, com.waylo.packagebookingservice.domain.Order o where o.id = s.orderId and s.supplierOrganizationId = :org
              and o.status = com.waylo.packagebookingservice.domain.OrderStatus.CONFIRMED
              and (:open = false or s.status = com.waylo.packagebookingservice.specialrequest.SpecialRequest.Status.OPEN)
              and s.erasedAt is null
              and (:allHotels = true or exists (select 1 from com.waylo.packagebookingservice.domain.OrderItem i
                                                where i.id = s.orderItemId and i.hotelId in :hotels))
            order by s.createdAt desc""")
    List<SpecialRequest> findForPartner(@Param("org") UUID organizationId, @Param("open") boolean openOnly,
                                        @Param("allHotels") boolean allHotels, @Param("hotels") java.util.Collection<UUID> hotels,
                                        org.springframework.data.domain.Pageable page);

    /** Organization wide (before D148). */
    default List<SpecialRequest> findForPartner(UUID organizationId, boolean openOnly, org.springframework.data.domain.Pageable page) {
        return findForPartner(organizationId, openOnly, true, List.of(new UUID(0L, 0L)), page);
    }

    /** Section 5: rows whose order was cancelled, failed or expired and that still hold text. */
    @Query("""
            select s from SpecialRequest s, com.waylo.packagebookingservice.domain.Order o where o.id = s.orderId and s.erasedAt is null
              and o.status not in (com.waylo.packagebookingservice.domain.OrderStatus.PENDING,
                                   com.waylo.packagebookingservice.domain.OrderStatus.CONFIRMED)""")
    List<SpecialRequest> findOfClosedOrders(org.springframework.data.domain.Pageable page);

    /** Section 5: rows of confirmed orders whose service ended before the cut-off. */
    @Query("""
            select s from SpecialRequest s, com.waylo.packagebookingservice.domain.OrderItem i
            where i.id = s.orderItemId and s.erasedAt is null
              and ((i.checkOut is not null and i.checkOut < :cutDay)
                or (i.checkOut is null and i.returnAt is not null and i.returnAt < :cutTime)
                or (i.checkOut is null and i.returnAt is null and i.pickupAt is not null and i.pickupAt < :cutTime))""")
    List<SpecialRequest> findEnded(@Param("cutDay") java.time.LocalDate cutDay, @Param("cutTime") java.time.LocalDateTime cutTime,
                                   org.springframework.data.domain.Pageable page);

    @Modifying
    @Query("""
            update SpecialRequest s set s.text = null, s.answerNote = null, s.guestNamesJson = null, s.erasedAt = :now
            where s.orderItemId in :ids""")
    int erase(@Param("ids") Collection<UUID> ids, @Param("now") Instant now);
}
