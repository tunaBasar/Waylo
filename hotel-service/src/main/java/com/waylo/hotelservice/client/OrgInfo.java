package com.waylo.hotelservice.client;

import java.util.UUID;

/** The part of auth-service GET /internal/organizations/{id} that hotel-service reads. */
public record OrgInfo(UUID id, String name) { }
