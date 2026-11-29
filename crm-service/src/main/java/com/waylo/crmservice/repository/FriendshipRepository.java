package com.waylo.crmservice.repository;

import com.waylo.crmservice.domain.Friendship;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface FriendshipRepository extends JpaRepository<Friendship, UUID> {

    @Query("select f from Friendship f where (f.requesterId = :a and f.addresseeId = :b) or (f.requesterId = :b and f.addresseeId = :a)")
    Optional<Friendship> findPair(@Param("a") UUID a, @Param("b") UUID b);

    @Query("select f from Friendship f where f.status = com.waylo.crmservice.domain.Friendship.Status.ACCEPTED "
            + "and (f.requesterId = :u or f.addresseeId = :u)")
    List<Friendship> findAccepted(@Param("u") UUID u);

    @Query("select f from Friendship f where f.status = com.waylo.crmservice.domain.Friendship.Status.ACCEPTED "
            + "and ((f.requesterId = :u and f.addresseeId in :others) or (f.addresseeId = :u and f.requesterId in :others))")
    List<Friendship> findAcceptedWith(@Param("u") UUID u, @Param("others") Collection<UUID> others);

    long countByRequesterIdAndCreatedAtAfter(UUID requesterId, java.time.Instant since);

    List<Friendship> findByAddresseeIdAndStatusOrderByCreatedAtDesc(UUID addresseeId, Friendship.Status status);

    List<Friendship> findByRequesterIdAndStatusOrderByCreatedAtDesc(UUID requesterId, Friendship.Status status);

    /** Race-safe insert: a concurrent duplicate pair inserts nothing (returns 0). */
    @Modifying
    @Query(value = "INSERT INTO friendships (id, requester_id, addressee_id, status, created_at) "
            + "VALUES (:id, :requester, :addressee, 'PENDING', NOW()) ON CONFLICT DO NOTHING", nativeQuery = true)
    int insertIfAbsent(@Param("id") UUID id, @Param("requester") UUID requester, @Param("addressee") UUID addressee);
}
