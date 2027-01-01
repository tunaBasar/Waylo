package com.waylo.crmservice.controller;

import com.waylo.crmservice.domain.SupportMessage;
import com.waylo.crmservice.repository.SupportMessageRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * Support block A2 (services only, /internal is guarded by CrmAccessFilter): the first sentence of the newest answer
 * the customer can see (partner or Waylo, never an internal remark), at most 140 characters, for the answer mail.
 */
@RestController
public class SupportPreviewController {

    static final int MAX = 140;
    private final SupportMessageRepository messages;

    public SupportPreviewController(SupportMessageRepository messages) {
        this.messages = messages;
    }

    public record AnswerPreview(String preview) {}

    @GetMapping("/internal/support-cases/{id}/answer-preview")
    @Transactional(readOnly = true)
    public AnswerPreview answerPreview(@PathVariable UUID id) {
        List<SupportMessage> all = messages.findByCaseIdOrderByCreatedAtAsc(id);
        for (int i = all.size() - 1; i >= 0; i--) {
            SupportMessage m = all.get(i);
            if (m.isInternal() || m.getAuthorRole() == SupportMessage.Role.CUSTOMER) continue;
            return new AnswerPreview(firstSentence(m.getBody()));
        }
        return new AnswerPreview(null);
    }

    /** First sentence (up to . ! ? or a line break), cut at a word with "…" when longer than 140 characters. */
    static String firstSentence(String body) {
        if (body == null) return null;
        String s = body.strip();
        if (s.isEmpty()) return null;
        int end = s.length();
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (ch == '\n' || ch == '\r') { end = i; break; }
            if ((ch == '.' || ch == '!' || ch == '?') && (i + 1 == s.length() || Character.isWhitespace(s.charAt(i + 1)))) { end = i + 1; break; }
        }
        s = s.substring(0, end).strip();
        if (s.length() <= MAX) return s;
        int cut = s.lastIndexOf(' ', MAX - 1);
        return s.substring(0, cut > 40 ? cut : MAX - 1).strip() + "…";
    }
}
