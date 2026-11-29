package com.waylo.hotelservice.dto;

/** One typeahead row of GET /api/hotels/cities. */
public record CitySuggestion(String city, String country, int hotelCount) {
}
