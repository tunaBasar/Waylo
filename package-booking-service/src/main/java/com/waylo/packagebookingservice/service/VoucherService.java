package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.Voucher;
import com.waylo.packagebookingservice.domain.VoucherStatus;
import com.waylo.packagebookingservice.dto.VoucherResponse;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.VoucherRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Voucher lifecycle. The secret code is a 128-bit value derived as HMAC-SHA256(server secret, voucherId) truncated to
 * 16 bytes (base64url, 22 chars), so it is unguessable without the server secret yet re-derivable for the owner. Only
 * its SHA-256 is stored and the code is never logged.
 *
 * Validity rule: hotel items are valid from check-in day 00:00 to check-out day 12:00 in Europe/Istanbul (hotel-service
 * has no per-hotel timezone yet). Items without stay dates are valid from creation for 365 days.
 */
@Service
public class VoucherService {

    public static final String PREFIX = "WAYLO1";
    static final ZoneId DEFAULT_ZONE = ZoneId.of("Europe/Istanbul");
    static final LocalTime CHECK_OUT_TIME = LocalTime.NOON;
    static final Duration NON_STAY_VALIDITY = Duration.ofDays(365);

    private final VoucherRepository voucherRepository;
    private final OrderItemRepository orderItemRepository;
    private final byte[] secret;

    public VoucherService(VoucherRepository voucherRepository, OrderItemRepository orderItemRepository,
                          @Value("${waylo.voucher.secret}") String secret) {
        if (secret == null || secret.length() < 32) {
            throw new IllegalStateException("waylo.voucher.secret must be at least 32 characters");
        }
        this.voucherRepository = voucherRepository;
        this.orderItemRepository = orderItemRepository;
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
    }

    /** Idempotent: items that already have a voucher are skipped. */
    @Transactional
    public void createForItems(List<OrderItem> items) {
        for (OrderItem item : items) {
            // fox 08.12: a DUFFEL ticket has no Waylo voucher or QR; the airline handles boarding (DUFFEL-ADAPTER-CONTRACT.md 3.5)
            if ("DUFFEL".equals(item.getSupplier())) continue;
            if (voucherRepository.findByOrderItemId(item.getId()).isPresent()) continue;
            Voucher v = new Voucher();
            v.setId(UUID.randomUUID());
            v.setOrderItemId(item.getId());
            v.setCodeHash(hash(deriveCode(v.getId())));
            v.setShortCodeHash(shortHash(shortCode(v.getId())));
            v.setStatus(VoucherStatus.ACTIVE);
            Instant[] window = window(item);
            v.setValidFrom(window[0]);
            v.setValidUntil(window[1]);
            voucherRepository.save(v);
        }
    }

    static Instant[] window(OrderItem item) {
        if (item.getVertical() == OrderItemVertical.CAR && item.getPickupAt() != null && item.getReturnAt() != null) {
            return new Instant[] { item.getPickupAt().minusHours(2).atZone(DEFAULT_ZONE).toInstant(), item.getReturnAt().atZone(DEFAULT_ZONE).toInstant() };
        }
        if (item.getVertical() == OrderItemVertical.BUS && item.getPickupAt() != null) {
            // boarding scan window: 2h before to 1h after the boarding stop departure
            Instant boarding = item.getPickupAt().atZone(DEFAULT_ZONE).toInstant();
            return new Instant[] { boarding.minus(Duration.ofHours(2)), boarding.plus(Duration.ofHours(1)) };
        }
        if (item.getVertical() == OrderItemVertical.TOUR && item.getPickupAt() != null) {
            // DECISIONS-3112 8.3: the agency scans on the departure day (Istanbul), from 00:00 to the end of that day
            java.time.LocalDate day = item.getPickupAt().toLocalDate();
            return new Instant[] { day.atStartOfDay(DEFAULT_ZONE).toInstant(), day.plusDays(1).atStartOfDay(DEFAULT_ZONE).toInstant() };
        }
        if (item.getVertical() == OrderItemVertical.FLIGHT && item.getDepartureAt() != null) {
            // check-in desk opens ~3h before departure; 1h grace after scheduled departure for delays
            return new Instant[] { item.getDepartureAt().minus(Duration.ofHours(3)), item.getDepartureAt().plus(Duration.ofHours(1)) };
        }
        if (item.getVertical() == OrderItemVertical.HOTEL && item.getCheckIn() != null && item.getCheckOut() != null) {
            return new Instant[] {
                    item.getCheckIn().atStartOfDay(DEFAULT_ZONE).toInstant(),
                    item.getCheckOut().atTime(CHECK_OUT_TIME).atZone(DEFAULT_ZONE).toInstant()};
        }
        Instant now = Instant.now();
        return new Instant[] {now, now.plus(NON_STAY_VALIDITY)};
    }

    @Transactional
    public void voidForItem(UUID orderItemId) {
        for (Voucher v : voucherRepository.findByOrderItemIdIn(List.of(orderItemId))) {
            if (v.getStatus() == VoucherStatus.ACTIVE) {
                v.setStatus(VoucherStatus.VOID);
                voucherRepository.save(v);
            }
        }
    }

    @Transactional
    public void voidForOrder(UUID orderId) {
        List<UUID> itemIds = orderItemRepository.findByOrderId(orderId).stream().map(OrderItem::getId).toList();
        for (Voucher v : voucherRepository.findByOrderItemIdIn(itemIds)) {
            if (v.getStatus() == VoucherStatus.ACTIVE) {
                v.setStatus(VoucherStatus.VOID);
                voucherRepository.save(v);
            }
        }
    }

    /** Caller must have verified ownership. Payload is only exposed while the voucher is ACTIVE. */
    @Transactional(readOnly = true)
    public List<VoucherResponse> listForOrder(UUID orderId) {
        List<OrderItem> items = orderItemRepository.findByOrderId(orderId);
        Map<UUID, OrderItem> byId = items.stream().collect(Collectors.toMap(OrderItem::getId, Function.identity()));
        return voucherRepository.findByOrderItemIdIn(byId.keySet()).stream()
                .map(v -> new VoucherResponse(v.getId(), v.getOrderItemId(), byId.get(v.getOrderItemId()).getDescription(),
                        v.getStatus() == VoucherStatus.ACTIVE ? payload(v.getId()) : null, v.getStatus().name(),
                        v.getValidFrom(), v.getValidUntil(), v.getRedeemedAt(),
                        v.getStatus() == VoucherStatus.ACTIVE ? shortCode(v.getId()) : null))
                .toList();
    }

    public String payload(UUID voucherId) {
        return PREFIX + ":" + voucherId + ":" + deriveCode(voucherId);
    }

    String deriveCode(UUID voucherId) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(Arrays.copyOf(hmac(voucherId.toString()), 16));
    }

    /** SHORT-CODE-CONTRACT 1: 31 signs without 0/O and 1/I/L. */
    public static final String SHORT_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
    public static final int SHORT_LENGTH = 8;

    /** The 8-sign short code of a voucher, re-derivable like the long code. */
    public String shortCode(UUID voucherId) {
        byte[] b = hmac("short:" + voucherId);
        StringBuilder out = new StringBuilder(SHORT_LENGTH);
        for (int i = 0; i < SHORT_LENGTH; i++) out.append(SHORT_ALPHABET.charAt((b[i] & 0xff) % SHORT_ALPHABET.length()));
        return out.toString();
    }

    /** Keyed (not plain) hash: the table alone does not let anyone try the 31^8 codes. */
    public String shortHash(String shortCode) {
        return HexFormat.of().formatHex(hmac("short-hash:" + shortCode));
    }

    /** Upper case, spaces and dashes removed; null unless exactly 8 signs of the alphabet. */
    public static String normalizeShort(String input) {
        if (input == null) return null;
        String s = input.replaceAll("[\\s-]", "").toUpperCase(java.util.Locale.ROOT);
        if (s.length() != SHORT_LENGTH) return null;
        for (int i = 0; i < s.length(); i++) if (SHORT_ALPHABET.indexOf(s.charAt(i)) < 0) return null;
        return s;
    }

    /** SHORT-CODE-CONTRACT 1: fills the short hash of old vouchers (all statuses, so used ones answer as with the QR). */
    @Transactional
    public int backfillShortHashes(int batch) {
        List<Voucher> todo = voucherRepository.findByShortCodeHashIsNull(org.springframework.data.domain.PageRequest.of(0, batch));
        for (Voucher v : todo) v.setShortCodeHash(shortHash(shortCode(v.getId())));
        return todo.size();
    }

    private byte[] hmac(String message) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return mac.doFinal(message.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC unavailable", e);
        }
    }

    static String hash(String code) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(code.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
