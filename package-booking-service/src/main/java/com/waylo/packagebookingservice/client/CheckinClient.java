package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.UUID;

/** checkin-service internal read (D67-D71). Signed X-Service-Token is added globally (service-auth-common). */
@FeignClient(name = "checkin-service", contextId = "checkinClient", path = "/internal/checkins")
public interface CheckinClient {

    /** True when any flight item of the order has a completed online check-in. Plain body, no ApiResponse wrapper. */
    @GetMapping("/orders/{orderId}/checked-in")
    OrderCheckedIn orderCheckedIn(@PathVariable("orderId") UUID orderId);

    record OrderCheckedIn(boolean checkedIn) {}
}
