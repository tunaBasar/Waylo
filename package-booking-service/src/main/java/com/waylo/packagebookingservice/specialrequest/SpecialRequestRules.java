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
     * Further guest names per room (section 4): blanks dropped, at most {@code maxTotal} names overall and {@code rooms}
     * rooms; null when there is none.
     */
    public static List<List<String>> guestNames(List<List<String>> raw, int rooms, int maxTotal) {
        if (raw == null) return null;
        if (raw.size() > Math.max(rooms, 1)) throw new BusinessRuleException(INVALID, "Too many rooms in guestNames");
        List<List<String>> out = new ArrayList<>();
        int total = 0;
        for (List<String> room : raw) {
            List<String> names = new ArrayList<>();
            if (room != null) {
                for (String n : room) {
                    if (n == null || n.isBlank()) continue;
                    String s = n.strip().replaceAll("\\s+", " ");
                    if (!NAME.matcher(s).matches()) throw new BusinessRuleException(INVALID, "A guest name is not valid");
                    names.add(s);
                }
            }
            total += names.size();
            out.add(names);
        }
        if (total > maxTotal) throw new BusinessRuleException(INVALID, "More guest names than guests");
        return total == 0 ? null : out;
    }
}
