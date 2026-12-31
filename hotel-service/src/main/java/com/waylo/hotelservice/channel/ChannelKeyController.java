package com.waylo.hotelservice.channel;

import com.waylo.hotelservice.channel.ChannelDtos.CreatedKeyView;
import com.waylo.hotelservice.channel.ChannelDtos.KeyCreateRequest;
import com.waylo.hotelservice.channel.ChannelDtos.KeyView;
import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.security.HotelAccessGuard;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * "Kanal bağlantısı" keys of an organization (partner panel, user token). Only the organization owner may manage
 * them, because a key reaches every hotel of the organization. The full key is in the create response only.
 */
@RestController
@RequestMapping("/api/partner/organizations/{orgId}/channel-keys")
public class ChannelKeyController {

    private final ChannelKeyService keys;
    private final HotelAccessGuard guard;

    public ChannelKeyController(ChannelKeyService keys, HotelAccessGuard guard) {
        this.keys = keys;
        this.guard = guard;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<KeyView>>> list(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                          @PathVariable UUID orgId) {
        guard.requireCreate(userId, orgId);
        return ResponseEntity.ok(ApiResponse.of(keys.list(orgId).stream().map(KeyView::of).toList()));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<CreatedKeyView>> create(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                             @PathVariable UUID orgId, @Valid @RequestBody KeyCreateRequest body) {
        guard.requireCreate(userId, orgId);
        ChannelKeyService.CreatedKey created = keys.create(orgId, userId, body.name(), body.permissions());
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
                .body(ApiResponse.of(new CreatedKeyView(KeyView.of(created.key()), created.secret())));
    }

    @PostMapping("/{keyId}/revoke")
    public ResponseEntity<ApiResponse<KeyView>> revoke(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                      @PathVariable UUID orgId, @PathVariable UUID keyId) {
        guard.requireCreate(userId, orgId);
        return ResponseEntity.ok(ApiResponse.of(KeyView.of(keys.revoke(orgId, userId, keyId))));
    }
}
