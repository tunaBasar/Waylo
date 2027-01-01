package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** crm-service friends API (SPLIT-BILL-CONTRACT.md section 1). Signed X-Service-Token is added globally. ids are comma separated. */
@FeignClient(name = "crm-service", contextId = "crmClient")
public interface CrmClient {

    @GetMapping("/internal/friends/check")
    Envelope<FriendCheck> checkFriends(@RequestParam("userId") UUID userId, @RequestParam("others") String others);

    @GetMapping("/internal/customers/display-names")
    Envelope<Map<String, String>> displayNames(@RequestParam("ids") String ids);

    /** Orders that ever had a support case (disputes included), open = not CLOSED; ids comma separated, at most 500. */
    @GetMapping("/internal/support-cases/by-orders")
    List<OrderCases> supportCasesByOrders(@RequestParam("orderIds") String orderIds);

    record OrderCases(UUID orderId, boolean open) {}

    record FriendCheck(boolean allFriends, List<UUID> notFriends) {}

    record Envelope<T>(boolean success, T data, String message) {}
}
