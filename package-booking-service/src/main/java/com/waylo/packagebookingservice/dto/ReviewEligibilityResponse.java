package com.waylo.packagebookingservice.dto;

import java.time.LocalDate;
import java.util.UUID;

/** Hotel review eligibility of one order item. reason is null when eligible, otherwise a stable rejection code.
 * guestFirstName, guestLastName (D135): the lead guest of the HOTEL item; hotel-service keeps only "Ayşe K." of it. */
public record ReviewEligibilityResponse(UUID orderItemId, boolean eligible, String reason, UUID customerId,
                                        UUID fulfillmentRef, UUID supplierOrganizationId, String description,
                                        LocalDate checkIn, LocalDate checkOut, String guestFirstName, String guestLastName) {}
