package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.CarRentalPickupClient;
import org.springframework.stereotype.Component;

/** s2-3: plugs car-rental-service's real handover state into {@link CarPickupGuard} (every cancel and refund path). */
@Component
public class CarRemotePickupCheck {

    public CarRemotePickupCheck(CarRentalPickupClient client) {
        CarPickupGuard.remote = rentalId -> {
            CarRentalPickupClient.RentalStateDto st;
            try {
                var e = client.state(rentalId);
                st = e == null ? null : e.data();
            } catch (com.waylo.packagebookingservice.exception.CarRejectedException gone) {
                if (gone.getCarStatus() == 404) return null; // no rental there: nothing can be out, the cancel goes on
                throw gone;
            }
            if (st == null) throw new IllegalStateException("car-rental-service gave no state");
            return st.pickedUpAt();
        };
    }
}
