package com.waylo.notificationservice.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.UUID;

/**
 * Support block A2: the first sentence of the newest answer a customer can see, for the answer mail. The event itself
 * still carries no message text; the mail reads it once from crm (X-Service-Token added globally).
 */
@FeignClient(name = "crm-service", contextId = "crmSupportClient", path = "/internal/support-cases")
public interface CrmSupportClient {

    @GetMapping("/{id}/answer-preview")
    AnswerPreview answerPreview(@PathVariable("id") UUID caseId);

    @JsonIgnoreProperties(ignoreUnknown = true)
    record AnswerPreview(String preview) {}
}
