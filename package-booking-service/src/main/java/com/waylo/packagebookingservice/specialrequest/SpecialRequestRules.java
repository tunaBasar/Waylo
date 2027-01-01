package com.waylo.packagebookingservice.specialrequest;

import com.waylo.packagebookingservice.exception.BusinessRuleException;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/** SPECIAL-REQUESTS-CONTRACT.md 4 and 5: pure text rules. Messages never repeat the customer's text. */
public final class SpecialRequestRules {

    public static final int MAX_TEXT = 500;
    public static final int MAX_NOTE = 200;
    public static final int MAX_EDITS = 10;
    public static final String INVALID = "SPECIAL_REQUEST_INVALID";

    /** http, www., ://, or a word.tld (2..24 letters) such as x.com; decimals like "1.5" and "saat 23.30" pass. */
    private static final Pattern LINK = Pattern.compile(
            "(?i)(https?|://|www\\.|\\b[\\p{L}\\d-]+\\.(com|net|org|info|biz|io|co|me|tr|ru|xyz|app|link|ly|to|site|online|shop)\\b)");
    private static final Pattern NAME = Pattern.compile("^[\\p{L}][\\p{L} .'’-]{1,99}$");

    private SpecialRequestRules() {}

    /** Trimmed text or null when blank; 422 when too long, with HTML or with a link. */
    public static String text(String raw, int max, String what) {
        if (raw == null) return null;
        String t = raw.strip().replaceAll("[\\p{Cntrl}&&[^\\n]]", " ");
        if (t.isEmpty()) return null;
        if (t.length() > max) throw new BusinessRuleException(INVALID, what + " must be at most " + max + " characters");
        if (t.indexOf('<') >= 0 || t.indexOf('>') >= 0) throw new BusinessRuleException(INVALID, what + " must not contain HTML");
        if (LINK.matcher(t).find()) throw new BusinessRuleException(INVALID, what + " must not contain links");
        return t;
    }

    /**
     * Further guest names per room (section 4): blanks dropped, room k at most {@code limits[k]} names (room 1 without
     * the lead guest); null when there is none.
     */
    public static List<List<String>> guestNames(List<List<String>> raw, int[] limits) {
        if (raw == null) return null;
        if (raw.size() > Math.max(limits.length, 1)) throw new BusinessRuleException(INVALID, "Too many rooms in guestNames");
        List<List<String>> out = new ArrayList<>();
        int total = 0;
        for (int k = 0; k < raw.size(); k++) {
            List<String> room = raw.get(k);
            List<String> names = new ArrayList<>();
            if (room != null) {
                for (String n : room) {
                    if (n == null || n.isBlank()) continue;
                    String s = n.strip().replaceAll("\\s+", " ");
                    if (!NAME.matcher(s).matches()) throw new BusinessRuleException(INVALID, "A guest name is not valid");
                    names.add(s);
                }
            }
            if (names.size() > (k < limits.length ? limits[k] : 0)) throw new BusinessRuleException(INVALID, "More guest names than guests");
            total += names.size();
            out.add(names);
        }
        return total == 0 ? null : out;
    }

    /** Guest name of the lead (1..80 letters, spaces, apostrophes, hyphens, like the order's GUEST_NAME rule); null when blank. */
    public static String leadName(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String s = raw.strip().replaceAll("\\s+", " ");
        if (s.length() > 80 || !s.matches("^[\\p{L} '\\-]+$")) throw new BusinessRuleException(INVALID, "A guest name is not valid");
        return s;
    }

    /** "Ayşe Yılmaz, Can Yılmaz" for one room, "1. oda: Ayşe Yılmaz; 2. oda: Ali Veli" for more; null when empty. */
    public static String namesLine(String lead, List<List<String>> rooms) {
        List<List<String>> all = new ArrayList<>();
        int n = Math.max(1, rooms == null ? 0 : rooms.size());
        for (int k = 0; k < n; k++) {
            List<String> r = new ArrayList<>();
            if (k == 0 && lead != null && !lead.isBlank()) r.add(lead.strip());
            if (rooms != null && k < rooms.size() && rooms.get(k) != null) r.addAll(rooms.get(k));
            all.add(r);
        }
        if (all.stream().allMatch(List::isEmpty)) return null;
        if (all.size() == 1) return String.join(", ", all.get(0));
        List<String> parts = new ArrayList<>();
        for (int k = 0; k < all.size(); k++) if (!all.get(k).isEmpty()) parts.add((k + 1) + ". oda: " + String.join(", ", all.get(k)));
        return String.join("; ", parts);
    }
}
