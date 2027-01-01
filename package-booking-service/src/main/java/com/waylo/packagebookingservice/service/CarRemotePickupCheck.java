package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.CarRentalPickupClient;
import org.springframework.stereotype.Component;

/** s2-3: plugs car-rental-service's real handover state into {@link CarPickupGuard} (every cancel and refund path). */
@Component
public class CarRemotePickupCheck {

    public CarRemotePickupCheck(CarRentalPickupClient client) {
        CarPickupGuard.remote = rentalId -> {
            var env = client.state(rentalId);
            if (env == null || env.data() == null) throw new IllegalStateException("car-rental-service gave no state");
            return env.data().pickedUpAt();
        };
    }
}
