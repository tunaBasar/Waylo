package com.waylo.busservice.service;

import com.waylo.busservice.exception.BusinessRuleException;

import java.util.regex.Pattern;

/** D143: the company's pet rule text, at most 300 characters, no links or markup; blank clears it. */
final class PetRules {
    static final int MAX = 300;
    private static final Pattern BAD = Pattern.compile("[<>]|https?://|www\\.", Pattern.CASE_INSENSITIVE);

    private PetRules() { }

    static String clean(String raw) {
        String t = raw.strip().replaceAll("\\s+", " ");
        if (t.isEmpty()) return null;
        if (t.length() > MAX || BAD.matcher(t).find()) {
            throw new BusinessRuleException("INVALID_PET_RULE", "Pet rule: at most " + MAX + " characters, no links");
        }
        return t;
    }
}
