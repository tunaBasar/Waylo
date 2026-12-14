package com.waylo.crmservice.service;

/**
 * TCKN checksum and customer-facing mask, mirrored from package-booking-service PassengerIdentity (same algorithm and
 * test vectors) so a saved traveller is accepted by the booking.
 */
public final class TravellerIdentity {

    public static final String TCKN = "TCKN";
    public static final String PASSPORT = "PASSPORT";

    private TravellerIdentity() { }

    public static boolean validTckn(String s) {
        if (s == null || !s.matches("[1-9][0-9]{10}")) return false;
        int[] d = new int[11];
        for (int i = 0; i < 11; i++) d[i] = s.charAt(i) - '0';
        int odd = d[0] + d[2] + d[4] + d[6] + d[8];
        int even = d[1] + d[3] + d[5] + d[7];
        if (Math.floorMod(odd * 7 - even, 10) != d[9]) return false;
        int sum = 0;
        for (int i = 0; i < 10; i++) sum += d[i];
        return sum % 10 == d[10];
    }

    /** TCKN "*******1234", passport "****5678" (same as bus-service and package-booking). */
    public static String mask(String type, String number) {
        if (number == null || number.isEmpty()) return null;
        String last = number.length() <= 4 ? number : number.substring(number.length() - 4);
        return (PASSPORT.equals(type) ? "****" : "*******") + last;
    }
}
