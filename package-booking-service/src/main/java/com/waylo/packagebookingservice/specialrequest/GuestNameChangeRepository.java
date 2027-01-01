package com.waylo.packagebookingservice.specialrequest;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface GuestNameChangeRepository extends JpaRepository<GuestNameChange, UUID> {

    List<GuestNameChange> findByOrderItemIdOrderByChangedAtDesc(UUID orderItemId);

    @Modifying
    @Query("delete from GuestNameChange c where c.orderItemId in :ids")
    int deleteForItems(@Param("ids") Collection<UUID> ids);
}
