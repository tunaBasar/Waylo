package com.waylo.packagebookingservice.listener;

import com.waylo.packagebookingservice.event.CarRentalReturnedEvent;
import com.waylo.packagebookingservice.service.RentalReturnReleaseService;

/** Test helper: runs the real listener logic for a service under test. */
public final class CarReturnListenerAccess {
    private CarReturnListenerAccess() { }

    public static void handle(RentalReturnReleaseService service, CarRentalReturnedEvent e) {
        new CarReturnListener(service).handle(e);
    }
}
