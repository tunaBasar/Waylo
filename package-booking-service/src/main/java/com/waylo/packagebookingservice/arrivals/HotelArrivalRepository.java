package com.waylo.packagebookingservice.arrivals;

import com.waylo.packagebookingservice.domain.OrderItem;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.UUID;

/** D133: one query per list (arrivals, departures, in house) of one hotel and day, paged, searchable by guest name. */
public interface HotelArrivalRepository extends Repository<OrderItem, UUID> {

    @Query(value = """
            select new com.waylo.packagebookingservice.arrivals.HotelArrivalRow(
                i.id, o.id, i.description, i.checkIn, i.checkOut, i.passengerFirstName, i.passengerLastName,
                i.adults, i.childrenCount, i.quantity, i.roomGuestsJson, cast(v.status as string), v.redeemedAt, o.customerId)
            from OrderItem i join Order o on o.id = i.orderId
            left join Voucher v on v.orderItemId = i.id
            where i.supplierOrganizationId = :orgId and i.hotelId = :hotelId
              and i.vertical = com.waylo.packagebookingservice.domain.OrderItemVertical.HOTEL
              and o.status = com.waylo.packagebookingservice.domain.OrderStatus.CONFIRMED
              and (i.cancelOutcome is null or i.cancelOutcome = 'NO_SHOW')
              and ((:kind = 'ARRIVING' and i.checkIn = :day) or (:kind = 'DEPARTING' and i.checkOut = :day)
                   or (:kind = 'IN_HOUSE' and i.checkIn <= :day and i.checkOut > :day))
              and (:q = '' or lower(concat(coalesce(i.passengerFirstName, ''), ' ', coalesce(i.passengerLastName, ''))) like :q)
            order by i.checkIn, i.passengerLastName, i.id
            """,
            countQuery = """
            select count(i) from OrderItem i join Order o on o.id = i.orderId
            where i.supplierOrganizationId = :orgId and i.hotelId = :hotelId
              and i.vertical = com.waylo.packagebookingservice.domain.OrderItemVertical.HOTEL
              and o.status = com.waylo.packagebookingservice.domain.OrderStatus.CONFIRMED
              and (i.cancelOutcome is null or i.cancelOutcome = 'NO_SHOW')
              and ((:kind = 'ARRIVING' and i.checkIn = :day) or (:kind = 'DEPARTING' and i.checkOut = :day)
                   or (:kind = 'IN_HOUSE' and i.checkIn <= :day and i.checkOut > :day))
              and (:q = '' or lower(concat(coalesce(i.passengerFirstName, ''), ' ', coalesce(i.passengerLastName, ''))) like :q)
            """)
    Page<HotelArrivalRow> find(@Param("orgId") UUID orgId, @Param("hotelId") UUID hotelId, @Param("kind") String kind,
                               @Param("day") LocalDate day, @Param("q") String q, Pageable pageable);
}
