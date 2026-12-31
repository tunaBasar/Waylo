package com.waylo.carrentalservice.repository;

import com.waylo.carrentalservice.domain.RentalReturnPhoto;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface RentalReturnPhotoRepository extends JpaRepository<RentalReturnPhoto, UUID> {
    List<RentalReturnPhoto> findByRentalId(UUID rentalId);
}
