package com.waylo.hotelservice.dto;

/** Response of GET /api/hotels/area: the trimmed input and its province (null when unknown). */
public record AreaResponse(String city, String province) {
}
