package com.waylo.carrentalservice.client;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;

/**
 * w1 (01.01.2027): a batch organization lookup that tells "gone" from "unknown". An id is gone only when auth-service
 * answered the batch that asked for it and left it out (the organization was deleted). When a batch fails, its ids and
 * all later ones stay unknown: neither found nor gone. Same class in bus, car and hotel service.
 */
public record OrgLookup<O>(Map<UUID, O> found, Set<UUID> gone) {

    public static final int CHUNK = 500;

    public static <O> OrgLookup<O> of(Collection<UUID> ids, Function<List<UUID>, List<O>> batch, Function<O, UUID> idOf) {
        Map<UUID, O> found = new HashMap<>();
        Set<UUID> gone = new HashSet<>();
        List<UUID> all = new ArrayList<>(new LinkedHashSet<>(ids));
        for (int i = 0; i < all.size(); i += CHUNK) {
            List<UUID> part = all.subList(i, Math.min(i + CHUNK, all.size()));
            List<O> answer;
            try {
                answer = batch.apply(part);
            } catch (RuntimeException e) {
                break; // auth did not answer: the rest stays unknown
            }
            if (answer == null) break;
            for (O o : answer) if (o != null && idOf.apply(o) != null) found.put(idOf.apply(o), o);
            for (UUID id : part) if (!found.containsKey(id)) gone.add(id);
        }
        return new OrgLookup<>(found, gone);
    }

    public boolean isGone(UUID id) {
        return gone.contains(id);
    }
}
