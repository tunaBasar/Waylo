package com.waylo.busservice.controller;

import com.waylo.busservice.domain.DocumentStatus;
import com.waylo.busservice.dto.ApiResponse;
import com.waylo.busservice.dto.BusDtos.*;
import com.waylo.busservice.service.AgentProfileService;
import com.waylo.busservice.service.BusService;
import com.waylo.busservice.service.DocumentService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/admin")
public class AdminBusController {

    private final DocumentService documents;
    private final BusService service;
    private final AgentProfileService agent;

    public AdminBusController(DocumentService documents, BusService service, AgentProfileService agent) {
        this.documents = documents;
        this.service = service;
        this.agent = agent;
    }

    /** Without page: the whole list (other callers). With page and size (at most 100): that page, total in X-Total-Count. */
    @GetMapping("/bus-documents")
    public ResponseEntity<ApiResponse<List<AdminDocumentResponse>>> list(@RequestParam(value = "status", required = false) DocumentStatus status,
                                                                       @RequestParam(value = "page", required = false) Integer page,
                                                                       @RequestParam(value = "size", defaultValue = "50") int size) {
        if (page == null) return ResponseEntity.ok(ApiResponse.of(documents.adminList(status)));
        DocumentService.AdminPage p = documents.adminPage(status, page, size);
        return ResponseEntity.ok().header("X-Total-Count", String.valueOf(p.total())).body(ApiResponse.of(p.items()));
    }

    @GetMapping("/bus-documents/number-usage")
    public ApiResponse<List<DocumentService.NumberUsage>> numberUsage(@RequestParam(value = "number", required = false) String number) {
        return ApiResponse.of(documents.numberUsage(number));
    }

    @GetMapping("/bus-documents/{id}/file")
    public ResponseEntity<byte[]> file(@PathVariable UUID id) {
        return PartnerBusController.attachment(documents.adminFile(id));
    }

    @PostMapping("/bus-documents/{id}/approve")
    public ApiResponse<DocumentResponse> approve(@RequestHeader("X-User-Id") UUID admin, @PathVariable UUID id) {
        return ApiResponse.of(documents.approve(admin, id));
    }

    @PostMapping("/bus-documents/{id}/reject")
    public ApiResponse<DocumentResponse> reject(@RequestHeader("X-User-Id") UUID admin, @PathVariable UUID id,
                                                @Valid @RequestBody RejectRequest req) {
        return ApiResponse.of(documents.reject(admin, id, req.reason()));
    }

    @GetMapping("/bus-vehicles")
    public ApiResponse<List<AdminBusResponse>> buses() { return ApiResponse.of(service.adminBuses()); }

    @GetMapping("/bus-terminals")
    public ApiResponse<List<TerminalResponse>> terminals() { return ApiResponse.of(service.listTerminals(false)); }

    @PostMapping("/bus-terminals")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<TerminalResponse> createTerminal(@Valid @RequestBody TerminalRequest req) {
        return ApiResponse.of(service.createTerminal(req));
    }

    @PutMapping("/bus-terminals/{id}")
    public ApiResponse<TerminalResponse> updateTerminal(@PathVariable UUID id, @Valid @RequestBody TerminalRequest req) {
        return ApiResponse.of(service.updateTerminal(id, req));
    }

    /** "Acente bilgileri" (BUS-COMPLIANCE-CONTRACT.md section 1); `complete` false means bus sales are closed. */
    @GetMapping("/bus-agent-profile")
    public ApiResponse<AgentProfileResponse> agentProfile() { return ApiResponse.of(agent.get()); }

    @PutMapping("/bus-agent-profile")
    public ApiResponse<AgentProfileResponse> updateAgentProfile(@RequestHeader("X-User-Id") UUID admin,
                                                                @Valid @RequestBody AgentProfileRequest req) {
        return ApiResponse.of(agent.update(admin, req));
    }
}
