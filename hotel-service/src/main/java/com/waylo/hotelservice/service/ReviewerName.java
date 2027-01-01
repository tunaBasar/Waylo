package com.waylo.hotelservice.service;

import java.util.Locale;

/** D135 (y9): the reviewer as shown, first name and the initial of the last name ("Ayşe K."), never the full name. */
public final class ReviewerName {

    private static final Locale TR = Locale.forLanguageTag("tr");

    private ReviewerName() { }

    /** "Ayşe K." from the guest name of the order item; null without a first name. */
    public static String of(String firstName, String lastName) {
        String first = firstName == null ? "" : firstName.trim().split("\\s+")[0];
        if (first.isEmpty()) return null;
        first = first.substring(0, 1).toUpperCase(TR) + first.substring(1).toLowerCase(TR);
        if (first.length() > 30) first = first.substring(0, 30);
        String last = lastName == null ? "" : lastName.trim();
        return last.isEmpty() ? first : first + " " + last.substring(0, 1).toUpperCase(TR) + ".";
    }
}
