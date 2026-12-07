package com.waylo.hotelservice.dto;

import java.util.List;

/**
 * Response of GET /api/hotels/area: the trimmed input, its province (null when unknown) and the ordered IATA codes
 * of the airports travellers use for the town (empty when none).
 */
public record AreaResponse(String city, String province, List<String> airports) {
}
