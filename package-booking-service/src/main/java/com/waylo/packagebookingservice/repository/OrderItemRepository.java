package com.waylo.packagebookingservice.repository;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.dto.PartnerOrderItemResponse;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;

import java.util.List;
import java.util.UUID;

public interface OrderItemRepository extends JpaRepository<OrderItem, UUID> {

    /** fox 08.12: ticketed DUFFEL items departed before {@code departedBefore} whose loyalty earn event is not out yet. */
    @Query("""
            select i from OrderItem i, Order o
            where o.id = i.orderId and o.status = com.waylo.packagebookingservice.domain.OrderStatus.CONFIRMED
              and i.vertical = com.waylo.packagebookingservice.domain.OrderItemVertical.FLIGHT and i.supplier = 'DUFFEL'
              and i.pnr is not null and i.cancelOutcome is null and i.earnEventPublishedAt is null
              and i.departureAt < :departedBefore
            """)
    List<OrderItem> findDuffelItemsToEarn(@Param("departedBefore") Instant departedBefore);

    List<OrderItem> findByFulfillmentRef(UUID fulfillmentRef);

    /**
     * DECISIONS-3112 2.3: row locks of one item for a cancel, always in the order voucher, then item (the pickup scan takes
     * them in the same order). Callers lock before they read the item, so they see the other side's committed outcome.
     */
    @Query(value = "SELECT CAST(id AS varchar) FROM vouchers WHERE order_item_id = :itemId FOR UPDATE", nativeQuery = true)
    List<String> lockVoucherOfItem(@Param("itemId") UUID itemId);

    @Query(value = "SELECT CAST(id AS varchar) FROM order_items WHERE id = :itemId FOR UPDATE", nativeQuery = true)
    List<String> lockItem(@Param("itemId") UUID itemId);

    /** DECISIONS-3112 1.2: the pickup of the item as stored now (a native read, never the persistence context's copy). */
    @Query(value = "SELECT CASE WHEN picked_up_at IS NULL THEN 0 ELSE 1 END FROM order_items WHERE id = :itemId", nativeQuery = true)
    Integer pickedUpFlag(@Param("itemId") UUID itemId);

    /** DECISIONS-3112 8.4: TOUR item ids of a tour hold without loading the entities (the caller locks them first). */
    @Query(value = "SELECT CAST(id AS varchar) FROM order_items WHERE fulfillment_ref = :ref AND vertical = 'TOUR'", nativeQuery = true)
    List<String> findTourItemIdsByFulfillmentRef(@Param("ref") UUID ref);

    /** DECISIONS-3112 8.4 review: scanned (REDEEMED) vouchers of the TOUR items of a departure's holds. */
    @Query(value = "SELECT count(*) FROM vouchers v JOIN order_items i ON i.id = v.order_item_id WHERE i.vertical = 'TOUR'"
            + " AND v.status = 'REDEEMED' AND i.fulfillment_ref IN (SELECT h.id FROM tour_holds h WHERE h.departure_id = :departureId)",
            nativeQuery = true)
    long countScannedTourVouchersOfDeparture(@Param("departureId") UUID departureId);

    @Query(value = "SELECT count(*) FROM vouchers v JOIN order_items i ON i.id = v.order_item_id WHERE i.vertical = 'TOUR'"
            + " AND v.status = 'REDEEMED' AND i.fulfillment_ref = :ref", nativeQuery = true)
    long countScannedTourVouchersOfHold(@Param("ref") UUID ref);

    /** TOUR items of a hold that have no cancel outcome yet (0 = every item refunded or otherwise settled). */
    @Query(value = "SELECT count(*) FROM order_items WHERE fulfillment_ref = :ref AND vertical = 'TOUR' AND cancel_outcome IS NULL",
            nativeQuery = true)
    long countUnsettledTourItems(@Param("ref") UUID ref);


    List<OrderItem> findByOrderId(UUID orderId);

    @Query("""
            select new com.waylo.packagebookingservice.dto.FlightAffectedItem(i.id, o.id, o.customerId)
            from OrderItem i join Order o on o.id = i.orderId
            where i.vertical = com.waylo.packagebookingservice.domain.OrderItemVertical.FLIGHT
              and i.flightNumber = :flightNumber
              and i.departureAt >= :fromTs
              and i.departureAt < :toTs
              and o.status = com.waylo.packagebookingservice.domain.OrderStatus.CONFIRMED
              and i.cancelOutcome is null
            """)
    List<com.waylo.packagebookingservice.dto.FlightAffectedItem> findConfirmedFlightItems(
            @Param("flightNumber") String flightNumber, @Param("fromTs") Instant fromTs, @Param("toTs") Instant toTs);

    List<OrderItem> findByOrderIdIn(java.util.Collection<UUID> orderIds);

    @Query(value = """
            select new com.waylo.packagebookingservice.dto.PartnerOrderItemResponse(
                i.id, o.id, cast(o.status as string), o.createdAt, i.description,
                i.unitAmount * i.quantity, i.currency, i.fulfillmentRef, i.pickupAt, i.returnAt,
                cast(i.vertical as string), i.checkIn, i.checkOut, i.passengerFirstName, i.passengerLastName,
                cast(v.status as string), i.cancelOutcome, i.refundAmount,
                v.checkedOutAt, v.version, i.adults, i.childrenCount, o.curatedPackageId, cp.title, i.roomGuestsJson)
            from OrderItem i join Order o on o.id = i.orderId
            left join Voucher v on v.orderItemId = i.id
            left join CuratedPackage cp on cp.id = o.curatedPackageId
            where i.supplierOrganizationId = :orgId
              and o.status in :statuses
              and o.createdAt >= :fromTs and o.createdAt < :toTs
              and (:allHotels = true or i.hotelId in :hotels)
            order by o.createdAt desc, i.id
            """,
            countQuery = """
            select count(i) from OrderItem i join Order o on o.id = i.orderId
            where i.supplierOrganizationId = :orgId
              and o.status in :statuses
              and o.createdAt >= :fromTs and o.createdAt < :toTs
              and (:allHotels = true or i.hotelId in :hotels)
            """)
    Page<PartnerOrderItemResponse> findPartnerItems(@Param("orgId") UUID orgId,
                                                    @Param("statuses") java.util.Collection<OrderStatus> statuses,
                                                    @Param("fromTs") Instant fromTs,
                                                    @Param("toTs") Instant toTs,
                                                    @Param("allHotels") boolean allHotels,
                                                    @Param("hotels") java.util.Collection<UUID> hotels,
                                                    Pageable pageable);

    /** Organization wide (no hotel scope), for the callers before D148. */
    default Page<PartnerOrderItemResponse> findPartnerItems(UUID orgId, java.util.Collection<OrderStatus> statuses, Instant fromTs,
                                                            Instant toTs, Pageable pageable) {
        return findPartnerItems(orgId, statuses, fromTs, toTs, true, java.util.List.of(new UUID(0L, 0L)), pageable);
    }
}
