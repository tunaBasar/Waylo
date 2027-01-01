package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.domain.PaymentReconciliation;
import com.waylo.paymentservice.domain.ReconciliationStatus;
import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.exception.AccessDeniedException;
import com.waylo.paymentservice.exception.AuthenticationRequiredException;
import com.waylo.paymentservice.domain.ReconciliationNote;
import com.waylo.paymentservice.exception.BadRequestException;
import com.waylo.paymentservice.exception.ResourceNotFoundException;
import com.waylo.paymentservice.repository.PaymentReconciliationRepository;
import com.waylo.paymentservice.repository.ReconciliationNoteRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.List;
import java.util.UUID;

/** ADMIN-only report of PaymentReconciliationJob decisions (RM-27). Needs a gateway route for /api/admin/payment-reconciliation. */
@RestController
@RequestMapping("/api/admin")
public class AdminReconciliationController {

    private final PaymentReconciliationRepository repository;
    private final ReconciliationNoteRepository notes;
    private final Clock clock;

    public AdminReconciliationController(PaymentReconciliationRepository repository, ReconciliationNoteRepository notes, Clock clock) {
        this.repository = repository;
        this.notes = notes;
        this.clock = clock;
    }

    /** D136 4: a note of a finding; `closes` marks the finding as done. Never touches money. */
    /** authorId lets the page show the employee's name (the gateway passes only the e-mail, stored as authorName). */
    public record Note(UUID id, UUID authorId, String authorName, String note, boolean closes, Instant createdAt) {
        static Note from(ReconciliationNote n) { return new Note(n.getId(), n.getAuthorId(), n.getAuthorName(), n.getNote(), n.isCloses(), n.getCreatedAt()); }
    }

    public record NoteRequest(String note, Boolean close) {}

    public record Item(UUID id, UUID paymentIntentId, UUID orderId, String providerPaymentId, String intentStatus,
                       String orderStatus, String status, String detail, Instant createdAt, List<Note> notes, boolean closed) {
        static Item from(PaymentReconciliation r, List<Note> notes) {
            return new Item(r.getId(), r.getPaymentIntentId(), r.getOrderId(), r.getProviderPaymentId(),
                    r.getIntentStatus().name(), r.getOrderStatus(), r.getStatus().name(), r.getDetail(), r.getCreatedAt(),
                    notes, notes.stream().anyMatch(Note::closes));
        }
    }

    public record PageResponse(List<Item> items, int page, int size, long total) {}

    @GetMapping("/payment-reconciliation")
    public ResponseEntity<ApiResponse<PageResponse>> list(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam(required = false) ReconciliationStatus status,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        if (!"ADMIN".equals(role)) throw new AccessDeniedException("Administrator role required");
        int p = Math.max(page, 0);
        int s = Math.min(Math.max(size, 1), 100);
        Page<PaymentReconciliation> result = repository.search(status, PageRequest.of(p, s));
        List<UUID> ids = result.getContent().stream().map(PaymentReconciliation::getId).toList();
        Map<UUID, List<Note>> byRec = ids.isEmpty() ? Map.of() : notes.findByReconciliationIdInOrderByCreatedAtAscIdAsc(ids).stream()
                .collect(Collectors.groupingBy(ReconciliationNote::getReconciliationId, Collectors.mapping(Note::from, Collectors.toList())));
        return ResponseEntity.ok(ApiResponse.of(new PageResponse(result.getContent().stream()
                .map(r -> Item.from(r, byRec.getOrDefault(r.getId(), List.of()))).toList(), p, s, result.getTotalElements())));
    }

    /** D136 4: write a note on a finding (3..1000 characters), optionally closing it. The author is the signed-in admin. */
    @PostMapping("/payment-reconciliation/{id}/notes")
    @Transactional
    public ResponseEntity<ApiResponse<Note>> addNote(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestHeader(value = "X-User-Email", required = false) String email,
            @PathVariable UUID id, @RequestBody NoteRequest body) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        if (!"ADMIN".equals(role)) throw new AccessDeniedException("Administrator role required");
        String text = body == null || body.note() == null ? "" : body.note().strip();
        if (text.length() < 3 || text.length() > 1000) throw new BadRequestException("VALIDATION_ERROR", "note must be 3..1000 characters");
        if (!repository.existsById(id)) throw new ResourceNotFoundException("Reconciliation", "id", id);
        String author = email == null || email.isBlank() ? null : email.strip();
        ReconciliationNote saved = notes.save(new ReconciliationNote(id, userId, author, text, body.close() != null && body.close(), clock.instant()));
        return ResponseEntity.ok(ApiResponse.of(Note.from(saved)));
    }
}
