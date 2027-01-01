package com.waylo.crmservice.controller;

import com.waylo.crmservice.domain.GroupRequest;
import com.waylo.crmservice.dto.ApiResponse;
import com.waylo.crmservice.dto.GroupDtos.*;
import com.waylo.crmservice.service.GroupPassengerService;
import com.waylo.crmservice.service.GroupRequestService;
import com.waylo.crmservice.service.PassengerListReader;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 7.2 to 7.4. Customer paths act on the caller's own requests (X-User-Id from the gateway, a
 * signed-in customer: the form has no guest mode). Admin paths need X-User-Role ADMIN ("Grup talepleri" operations page).
 */
@RestController
public class GroupRequestController {

    private final GroupRequestService service;
    private final GroupPassengerService passengers;

    public GroupRequestController(GroupRequestService service, GroupPassengerService passengers) {
        this.service = service;
        this.passengers = passengers;
    }

    public record Decision(UUID offerId) {}

    // ---- customer ----

    @PostMapping("/api/me/group-requests")
    public ResponseEntity<ApiResponse<RequestResponse>> create(@RequestHeader("X-User-Id") UUID userId, @RequestBody CreateRequest body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.create(userId, body)));
    }

    @GetMapping("/api/me/group-requests")
    public ResponseEntity<ApiResponse<List<RequestResponse>>> mine(@RequestHeader("X-User-Id") UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(service.listMine(userId)));
    }

    /** The CSV template of the passenger list (UTF-8 with BOM so Excel shows the Turkish letters). */
    @GetMapping("/api/me/group-requests/passenger-template")
    public ResponseEntity<byte[]> template() {
        return csv(("\uFEFF" + PassengerListReader.TEMPLATE).getBytes(StandardCharsets.UTF_8), "yolcu-listesi-sablonu.csv");
    }

    @GetMapping("/api/me/group-requests/{id}")
    public ResponseEntity<ApiResponse<RequestResponse>> mineById(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.getMine(userId, id)));
    }

    @PostMapping("/api/me/group-requests/{id}/accept")
    public ResponseEntity<ApiResponse<RequestResponse>> accept(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id,
                                                               @RequestBody(required = false) Decision body) {
        return ResponseEntity.ok(ApiResponse.of(service.accept(userId, id, body == null ? null : body.offerId())));
    }

    @PostMapping("/api/me/group-requests/{id}/decline")
    public ResponseEntity<ApiResponse<RequestResponse>> decline(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id,
                                                                @RequestBody(required = false) Decision body) {
        return ResponseEntity.ok(ApiResponse.of(service.decline(userId, id, body == null ? null : body.offerId())));
    }

    /** COMPANY-CUSTOMERS-CONTRACT 1.4: "Soru sor", "Değişiklik iste" or the answer to a question of operations. */
    @PostMapping("/api/me/group-requests/{id}/messages")
    public ResponseEntity<ApiResponse<RequestResponse>> myMessage(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id,
                                                                 @RequestBody(required = false) MessageRequest body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.customerMessage(userId, id, body)));
    }

    @GetMapping("/api/me/group-requests/{id}/passengers")
    public ResponseEntity<ApiResponse<List<PassengerView>>> myPassengers(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(passengers.list(userId, id)));
    }

    @PostMapping("/api/me/group-requests/{id}/passengers")
    public ResponseEntity<ApiResponse<PassengerCheck>> myUpload(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id,
                                                                @RequestBody PassengerUpload body) {
        return ResponseEntity.ok(ApiResponse.of(passengers.upload(userId, id, body)));
    }

    @DeleteMapping("/api/me/group-requests/{id}/passengers")
    public ResponseEntity<Void> myDelete(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id) {
        passengers.deleteList(userId, id);
        return ResponseEntity.noContent().build();
    }

    /** D151 one person added with the same checks as a CSV row. */
    @PostMapping("/api/me/group-requests/{id}/passengers/one")
    public ResponseEntity<ApiResponse<PassengerCheck>> myAddOne(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id,
                                                                @RequestBody PassengerOne body) {
        return ResponseEntity.ok(ApiResponse.of(passengers.addOne(userId, id, body)));
    }

    @DeleteMapping("/api/me/group-requests/{id}/passengers/{position}")
    public ResponseEntity<Void> myRemoveOne(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id, @PathVariable int position) {
        passengers.removeOne(userId, id, position);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/api/me/group-requests/{id}/passengers/{position}/room")
    public ResponseEntity<ApiResponse<PassengerView>> myRoom(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id,
                                                             @PathVariable int position, @RequestBody RoomChange body) {
        return ResponseEntity.ok(ApiResponse.of(passengers.changeRoom(userId, id, position, body == null ? null : body.room())));
    }

    /** D151 print pages: full names and rooms, owner only. kind ROOMS or PASSENGERS (for the access log). */
    @GetMapping("/api/me/group-requests/{id}/passengers/print")
    public ResponseEntity<ApiResponse<PrintList>> myPrint(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id,
                                                          @RequestParam(defaultValue = "PASSENGERS") String kind) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "no-store").body(ApiResponse.of(passengers.printList(userId, id, kind)));
    }

    /** "Yolcularım" filled from the same list reader, up to its limit. */
    @PostMapping("/api/customers/me/travellers/import")
    public ResponseEntity<ApiResponse<TravellerImport>> importTravellers(@RequestHeader("X-User-Id") UUID userId,
                                                                         @RequestBody PassengerUpload body) {
        return ResponseEntity.ok(ApiResponse.of(passengers.importTravellers(userId, body)));
    }

    // ---- operations (ADMIN) ----

    @GetMapping("/api/admin/group-requests")
    public ResponseEntity<ApiResponse<List<RequestResponse>>> adminList(@RequestHeader(value = "X-User-Role", required = false) String role,
                                                                       @RequestParam(required = false) GroupRequest.Status status,
                                                                       @RequestParam(required = false) Integer page,
                                                                       @RequestParam(defaultValue = "50") int size,
                                                                       @RequestParam(defaultValue = "false") boolean open) {
        SupportCaseController.requireAdmin(role);
        if (page == null) return ResponseEntity.ok(ApiResponse.of(service.listAll(status)));
        GroupRequestService.RequestPage p = service.page(status, open, page, size); // hog 01.01.2027: pages instead of a silent cap
        return ResponseEntity.ok().header("X-Total-Count", String.valueOf(p.total())).body(ApiResponse.of(p.items()));
    }

    @GetMapping("/api/admin/group-requests/waiting")
    public ResponseEntity<ApiResponse<WaitingResponse>> waiting(@RequestHeader(value = "X-User-Role", required = false) String role) {
        SupportCaseController.requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.waiting()));
    }

    @GetMapping("/api/admin/group-requests/{id}")
    public ResponseEntity<ApiResponse<RequestResponse>> adminGet(@RequestHeader(value = "X-User-Role", required = false) String role,
                                                                @PathVariable UUID id) {
        SupportCaseController.requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.getAny(id)));
    }

    @PostMapping("/api/admin/group-requests/{id}/review")
    public ResponseEntity<ApiResponse<RequestResponse>> review(@RequestHeader(value = "X-User-Role", required = false) String role,
                                                              @PathVariable UUID id) {
        SupportCaseController.requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.startReview(id)));
    }

    @PutMapping("/api/admin/group-requests/{id}/note")
    public ResponseEntity<ApiResponse<RequestResponse>> note(@RequestHeader(value = "X-User-Role", required = false) String role,
                                                            @PathVariable UUID id, @RequestBody NoteRequest body) {
        SupportCaseController.requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.setNote(id, body == null ? null : body.internalNote())));
    }

    /** D152 (3): tick or untick CONTRACT_SENT, DEPOSIT_RECEIVED or CONFIRMED of an accepted request. */
    @PutMapping("/api/admin/group-requests/{id}/steps/{step}")
    public ResponseEntity<ApiResponse<RequestResponse>> step(@RequestHeader(value = "X-User-Role", required = false) String role,
                                                            @PathVariable UUID id, @PathVariable String step,
                                                            @RequestBody(required = false) StepRequest body) {
        SupportCaseController.requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.tickStep(id, step, body == null ? null : body.done())));
    }

    @PostMapping("/api/admin/group-requests/{id}/offers")
    public ResponseEntity<ApiResponse<RequestResponse>> offer(@RequestHeader("X-User-Id") UUID userId,
                                                             @RequestHeader(value = "X-User-Role", required = false) String role,
                                                             @PathVariable UUID id, @RequestBody OfferRequest body) {
        SupportCaseController.requireAdmin(role);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.sendOffer(userId, id, body)));
    }

    @PostMapping("/api/admin/group-requests/{id}/messages")
    public ResponseEntity<ApiResponse<RequestResponse>> adminMessage(@RequestHeader("X-User-Id") UUID userId,
                                                                    @RequestHeader(value = "X-User-Role", required = false) String role,
                                                                    @PathVariable UUID id, @RequestBody(required = false) MessageRequest body) {
        SupportCaseController.requireAdmin(role);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.operationsMessage(userId, id, body)));
    }

    @PostMapping("/api/admin/group-requests/{id}/close")
    public ResponseEntity<ApiResponse<RequestResponse>> close(@RequestHeader(value = "X-User-Role", required = false) String role,
                                                             @PathVariable UUID id) {
        SupportCaseController.requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.close(id)));
    }

    @GetMapping("/api/admin/group-requests/{id}/passengers")
    public ResponseEntity<ApiResponse<List<PassengerView>>> adminPassengers(@RequestHeader(value = "X-User-Role", required = false) String role,
                                                                           @PathVariable UUID id) {
        SupportCaseController.requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(passengers.list(null, id)));
    }

    @PostMapping("/api/admin/group-requests/{id}/passengers")
    public ResponseEntity<ApiResponse<PassengerCheck>> adminUpload(@RequestHeader(value = "X-User-Role", required = false) String role,
                                                                  @PathVariable UUID id, @RequestBody PassengerUpload body) {
        SupportCaseController.requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(passengers.upload(null, id, body)));
    }

    @GetMapping("/api/admin/group-requests/{id}/passengers/print")
    public ResponseEntity<ApiResponse<PrintList>> adminPrint(@RequestHeader(value = "X-User-Role", required = false) String role,
                                                             @PathVariable UUID id, @RequestParam(defaultValue = "PASSENGERS") String kind) {
        SupportCaseController.requireAdmin(role);
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "no-store").body(ApiResponse.of(passengers.printList(null, id, kind)));
    }

    /** Full list for operations only; cells that a spreadsheet would run as a formula are escaped. */
    @GetMapping("/api/admin/group-requests/{id}/passengers.csv")
    public ResponseEntity<byte[]> export(@RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id) {
        SupportCaseController.requireAdmin(role);
        return csv(passengers.exportCsv(id), "grup-yolculari-" + id + ".csv");
    }

    private static ResponseEntity<byte[]> csv(byte[] body, String filename) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header("X-Content-Type-Options", "nosniff")
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .body(body);
    }
}
