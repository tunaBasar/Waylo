package com.waylo.hotelservice.channel;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ChannelApiKeyRepository extends JpaRepository<ChannelApiKey, UUID> {

    Optional<ChannelApiKey> findByKeyPrefix(String keyPrefix);

    List<ChannelApiKey> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);

    Optional<ChannelApiKey> findByIdAndOrganizationId(UUID id, UUID organizationId);
}
