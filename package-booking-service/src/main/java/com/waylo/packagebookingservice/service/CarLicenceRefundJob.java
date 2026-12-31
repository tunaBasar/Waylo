package com.waylo.packagebookingservice.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.UUID;

/** DECISIONS-3112 2.3: works the due rows of car_licence_refunds; each row on its own, a failing one waits for its pause. */
@Component
public class CarLicenceRefundJob {

    private final CarLicenceRefundService refunds;

    public CarLicenceRefundJob(CarLicenceRefundService refunds) { this.refunds = refunds; }

    @Scheduled(fixedDelayString = "${waylo.car-licence-refund.interval-ms:30000}", initialDelay = 20000)
    public void run() {
        for (UUID rentalId : refunds.due(50)) refunds.process(rentalId);
    }
}
