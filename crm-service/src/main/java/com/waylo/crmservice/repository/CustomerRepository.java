package com.waylo.crmservice.repository;

import com.waylo.crmservice.domain.Customer;
import com.waylo.crmservice.domain.CustomerTier;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CustomerRepository extends JpaRepository<Customer, UUID> {
    /** LOYALTY-CONTRACT.md 1: every balance change locks the customer row first. */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM Customer c WHERE c.id = :id")
    Optional<Customer> findByIdForUpdate(@Param("id") UUID id);

    Optional<Customer> findByEmail(String email);
    Optional<Customer> findByEmailIgnoreCase(String email);
    List<Customer> findByTier(CustomerTier tier);
    List<Customer> findByActiveTrue();
    boolean existsByEmail(String email);
    List<Customer> findByFirstNameContainingIgnoreCaseOrLastNameContainingIgnoreCase(String firstName, String lastName);
    /** Admin list (F60): newest customers first. The page searches client-side, so no cap. */
    List<Customer> findAllByOrderByCreatedAtDesc();

    /**
     * Creates the CRM record for an auth user with the SAME id as the auth userId, so that
     * customerId on bookings/orders resolves directly. Idempotent: a repeated event, or an
     * email already owned by another customer, inserts nothing (returns 0).
     */
    @Modifying
    @Query(value = "INSERT INTO customers (id, first_name, last_name, email, tier, loyalty_points, active, created_at, updated_at) "
            + "VALUES (:id, :firstName, :lastName, :email, 'BRONZE', 0, TRUE, NOW(), NOW()) ON CONFLICT DO NOTHING",
            nativeQuery = true)
    int insertIfAbsent(@Param("id") UUID id, @Param("firstName") String firstName,
                       @Param("lastName") String lastName, @Param("email") String email);

    /**
     * Links a manually created customer (same email, different id) to an auth user by re-keying it to the auth userId.
     * customers.id has no foreign keys inside crm_db, so the row keeps its tier, points, phone and passport. Only runs
     * when no customer with id = userId exists yet, so it is idempotent and never merges two rows.
     */
    @Modifying
    @Query(value = "UPDATE customers SET id = :userId, updated_at = NOW() WHERE lower(email) = :email AND active = TRUE "
            + "AND id <> :userId AND NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = :userId)", nativeQuery = true)
    int linkByEmail(@Param("userId") UUID userId, @Param("email") String email);
}
