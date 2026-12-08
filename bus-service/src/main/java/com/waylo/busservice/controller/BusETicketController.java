package com.waylo.busservice.controller;

import com.waylo.busservice.dto.ApiResponse;
import com.waylo.busservice.dto.BusDtos.ETicket;
import com.waylo.busservice.service.ETicketService;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** Customer e-ticket (BUS-COMPLIANCE-CONTRACT.md section 6.2): owner or admin, identities masked. */
@RestController
public class BusETicketController {

    private final ETicketService tickets;

    public BusETicketController(ETicketService tickets) {
        this.tickets = tickets;
    }

    @GetMapping("/api/bus-bookings/{id}/e-ticket")
    public ApiResponse<ETicket> eTicket(@RequestHeader("X-User-Id") UUID user,
                                        @RequestHeader(value = "X-User-Role", required = false) String role,
                                        @PathVariable UUID id) {
        return ApiResponse.of(tickets.eTicket(id, user, "ADMIN".equals(role)));
    }
}
