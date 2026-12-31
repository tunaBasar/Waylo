package com.waylo.hotelservice.dto;

/**
 * One typeahead row of GET /api/hotels/cities. {@code city} is what the search uses; {@code label} is shown instead
 * when the row is a district or region leading somewhere else ("Kaş (Antalya)", "Kapadokya (Nevşehir)",
 * PERSONA-FIXES 9.6), null for a plain city.
 */
public record CitySuggestion(String city, String country, int hotelCount, String label) {

    public CitySuggestion(String city, String country, int hotelCount) {
        this(city, country, hotelCount, null);
    }

    public CitySuggestion withLabel(String newLabel) {
        return new CitySuggestion(city, country, hotelCount, newLabel);
    }
}
