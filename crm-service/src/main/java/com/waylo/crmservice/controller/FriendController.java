package com.waylo.crmservice.controller;

import com.waylo.crmservice.dto.ApiResponse;
import com.waylo.crmservice.dto.FriendDtos.CheckResponse;
import com.waylo.crmservice.dto.FriendDtos.FriendRequestBody;
import com.waylo.crmservice.dto.FriendDtos.FriendResponse;
import com.waylo.crmservice.dto.FriendDtos.RequestAccepted;
import com.waylo.crmservice.dto.FriendDtos.RequestsResponse;
import com.waylo.crmservice.service.FriendService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Split-bill friends. Identity comes from the gateway (X-User-Id). Internal endpoints need a verified service token. */
@RestController
public class FriendController {

    static final int MAX_IDS = 200;

    private final FriendService service;

    public FriendController(FriendService service) {
        this.service = service;
    }

    @PostMapping("/api/friends/requests")
    public ResponseEntity<ApiResponse<RequestAccepted>> request(@RequestHeader("X-User-Id") UUID userId,
                                                               @Valid @RequestBody FriendRequestBody body) {
        service.request(userId, body.email());
        // Identical answer whether or not the e-mail belongs to an account (no account enumeration).
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(ApiResponse.of(new RequestAccepted("Arkadaşlık isteği gönderildi (e-posta kayıtlıysa)."), null));
    }

    @GetMapping("/api/friends")
    public ResponseEntity<ApiResponse<List<FriendResponse>>> friends(@RequestHeader("X-User-Id") UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(service.friends(userId)));
    }

    @GetMapping("/api/friends/requests")
    public ResponseEntity<ApiResponse<RequestsResponse>> requests(@RequestHeader("X-User-Id") UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(service.requests(userId)));
    }

    @PostMapping("/api/friends/requests/{id}/accept")
    public ResponseEntity<ApiResponse<Void>> accept(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id) {
        service.accept(userId, id);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    @PostMapping("/api/friends/requests/{id}/decline")
    public ResponseEntity<ApiResponse<Void>> decline(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id) {
        service.decline(userId, id);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    @DeleteMapping("/api/friends/{userId}")
    public ResponseEntity<ApiResponse<Void>> remove(@RequestHeader("X-User-Id") UUID me, @PathVariable("userId") UUID other) {
        service.remove(me, other);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    // ---- internal (service token verified by service-auth-common, enforced again in CrmAccessFilter) ----

    @GetMapping("/internal/friends/check")
    public ResponseEntity<ApiResponse<CheckResponse>> check(@RequestParam UUID userId, @RequestParam String others) {
        return ResponseEntity.ok(ApiResponse.of(service.check(userId, parseIds(others))));
    }

    @GetMapping("/internal/customers/display-names")
    public ResponseEntity<ApiResponse<Map<UUID, String>>> displayNames(@RequestParam String ids) {
        return ResponseEntity.ok(ApiResponse.of(new LinkedHashMap<>(service.displayNames(parseIds(ids)))));
    }

    static List<UUID> parseIds(String csv) {
        List<UUID> out = new ArrayList<>();
        if (csv == null) return out;
        for (String s : csv.split(",")) {
            if (s.isBlank()) continue;
            UUID id = UUID.fromString(s.trim());
            if (!out.contains(id)) out.add(id);
        }
        if (out.size() > MAX_IDS) throw new IllegalArgumentException("Too many ids (max " + MAX_IDS + ")");
        return out;
    }
}
