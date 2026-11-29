package com.waylo.crmservice.repository;

import com.waylo.crmservice.domain.FavouriteHotel;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface FavouriteHotelRepository extends JpaRepository<FavouriteHotel, FavouriteHotel.Key> {

    List<FavouriteHotel> findByCustomerIdOrderByCreatedAtDesc(UUID customerId);

    long countByCustomerId(UUID customerId);

    boolean existsByCustomerIdAndHotelId(UUID customerId, UUID hotelId);

    void deleteByCustomerIdAndHotelId(UUID customerId, UUID hotelId);
}
