package com.waylo.hotelservice.bulkprice;

import com.waylo.hotelservice.bulkprice.BulkPriceDtos.ChangedNight;

import java.util.List;

/** Undo refused: these nights were changed again after the bulk operation. */
public class BulkUndoConflictException extends RuntimeException {

    private final transient List<ChangedNight> nights;

    public BulkUndoConflictException(List<ChangedNight> nights) {
        super("Undo refused: " + nights.size() + " night(s) were changed after this bulk change");
        this.nights = List.copyOf(nights);
    }

    public List<ChangedNight> getNights() { return nights; }
}
