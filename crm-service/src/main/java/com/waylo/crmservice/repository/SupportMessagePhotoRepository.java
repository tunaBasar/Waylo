package com.waylo.crmservice.repository;

import com.waylo.crmservice.domain.SupportMessagePhoto;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface SupportMessagePhotoRepository extends JpaRepository<SupportMessagePhoto, UUID> {

    /** D134: id and message of a photo, never its bytes (opening a case must not read up to 40 images). */
    interface PhotoRef {
        UUID getId();
        UUID getMessageId();
    }

    @Query("select p.id as id, p.messageId as messageId from SupportMessagePhoto p where p.caseId = :caseId and p.messageId is not null")
    List<PhotoRef> findSentRefs(@Param("caseId") UUID caseId);

    /** Ties unsent photos of this case to a message; the caller compares the count with the ids it asked for. */
    @Modifying(flushAutomatically = true)
    @Query("update SupportMessagePhoto p set p.messageId = :messageId where p.id in :ids and p.caseId = :caseId and p.messageId is null")
    int attach(@Param("caseId") UUID caseId, @Param("messageId") UUID messageId, @Param("ids") Collection<UUID> ids);

    long countByCaseIdAndMessageIdIsNull(UUID caseId);

    long countByCaseId(UUID caseId);
}
