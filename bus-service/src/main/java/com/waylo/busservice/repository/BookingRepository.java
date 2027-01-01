package com.waylo.busservice.repository;

import com.waylo.busservice.domain.Booking;
import com.waylo.busservice.domain.BookingStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BookingRepository extends JpaRepository<Booking, UUID> {

    Optional<Booking> findByIdempotencyKey(String idempotencyKey);

    List<Booking> findByCustomerIdOrderByCreatedAtDesc(UUID customerId);

    List<Booking> findByOrganizationIdAndStatusInOrderByCreatedAtDesc(UUID organizationId, Collection<BookingStatus> statuses);

    List<Booking> findByTripIdAndStatusIn(UUID tripId, Collection<BookingStatus> statuses);

    List<Booking> findByTripIdInAndStatusIn(Collection<UUID> tripIds, Collection<BookingStatus> statuses);

    String PAGE_FROM = " from Booking b, TripStop s where s.tripId = b.tripId and s.seq = b.fromSeq"
            + " and b.organizationId = :orgId and b.status in :statuses and s.departureAt >= :from and s.departureAt < :to"
            + " and (:q is null or lower(b.orderCorrelationId) like :q"
            + " or exists (select 1 from Ticket t where t.bookingId = b.id and lower(t.passengerName) like :q)"
            + " or exists (select 1 from Trip tr where tr.id = b.tripId and lower(tr.code) like :q))";

    /**
     * Partner bookings (one page): sold or cancelled bookings whose boarding stop departs in [from, to), search in the order
     * code, a passenger name or the trip code (q is a lower case LIKE pattern or null). By boarding time, newest first when
     * desc (the order is in the query: a Pageable sort would be prefixed with b.).
     */
    @Query(value = "select b" + PAGE_FROM + " order by case when :desc = true then s.departureAt end desc, s.departureAt asc, b.id",
            countQuery = "select count(b)" + PAGE_FROM)
    org.springframework.data.domain.Page<Booking> page(@Param("orgId") UUID orgId, @Param("statuses") Collection<BookingStatus> statuses,
                                                     @Param("from") Instant from, @Param("to") Instant to, @Param("q") String q,
                                                     @Param("desc") boolean desc, org.springframework.data.domain.Pageable pageable);

    @Query("select b from Booking b where b.status = 'HELD' and b.holdExpiresAt <= :now")
    List<Booking> findExpiredHolds(@Param("now") Instant now);
}
