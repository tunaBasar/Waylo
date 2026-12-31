package com.waylo.packagebookingservice.tour;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface TourPhotoRepository extends JpaRepository<TourPhoto, UUID> {

    List<TourPhoto> findByTourIdOrderByPositionAsc(UUID tourId);

    List<TourPhoto> findByTourIdInAndReviewStatusOrderByPositionAsc(Collection<UUID> tourIds, TourPhoto.Review review);

    List<TourPhoto> findByReviewStatusOrderByCreatedAtAsc(TourPhoto.Review review);

    long countByTourId(UUID tourId);
}
