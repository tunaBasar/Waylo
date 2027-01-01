package com.waylo.notificationservice.text;

/**
 * i3 (01.01.2027): the order code the customer sees on his order pages ("#f9bb70e2", the first 8 characters of the id),
 * never the long id in a notification text. Links keep the full id.
 */
public final class OrderCode {

    private OrderCode() { }

    public static String of(Object orderId) {
        if (orderId == null) return "";
        String s = orderId.toString();
        return "#" + (s.length() > 8 ? s.substring(0, 8) : s);
    }
}
