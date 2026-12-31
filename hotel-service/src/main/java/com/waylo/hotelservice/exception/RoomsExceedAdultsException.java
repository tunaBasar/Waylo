package com.waylo.hotelservice.exception;

/** PERSONA-FIXES 13.1: more rooms than adults. 400 ROOMS_EXCEED_ADULTS. */
public class RoomsExceedAdultsException extends PublicationException {

    public RoomsExceedAdultsException() {
        super(400, "ROOMS_EXCEED_ADULTS", "Her odada en az bir yetişkin olmalı.");
    }
}
