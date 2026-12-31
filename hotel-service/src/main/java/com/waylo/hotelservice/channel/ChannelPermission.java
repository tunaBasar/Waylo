package com.waylo.hotelservice.channel;

import java.util.EnumSet;
import java.util.Set;
import java.util.stream.Collectors;

public enum ChannelPermission {
    AVAILABILITY_READ,
    AVAILABILITY_WRITE,
    RATES_READ,
    RATES_WRITE,
    RESERVATIONS_READ;

    public static Set<ChannelPermission> parse(String csv) {
        Set<ChannelPermission> out = EnumSet.noneOf(ChannelPermission.class);
        if (csv == null) {
            return out;
        }
        for (String p : csv.split(",")) {
            String s = p.trim();
            if (!s.isEmpty()) {
                out.add(ChannelPermission.valueOf(s));
            }
        }
        return out;
    }

    public static String csv(Set<ChannelPermission> set) {
        return set.stream().sorted().map(Enum::name).collect(Collectors.joining(","));
    }
}
