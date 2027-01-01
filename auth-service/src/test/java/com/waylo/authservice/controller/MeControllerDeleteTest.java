package com.waylo.authservice.controller;

import com.waylo.authservice.service.AccountService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class MeControllerDeleteTest {
    private final UUID id = UUID.randomUUID();
    private AccountService service;
    private com.waylo.authservice.client.UserBusinessClient business;
    private MockMvc mvc;
    private static final com.waylo.authservice.client.UserBusinessClient.Envelope NOTHING =
            new com.waylo.authservice.client.UserBusinessClient.Envelope(true, new com.waylo.authservice.client.UserBusinessClient.Business(false, java.util.List.of(), java.util.List.of(), java.util.List.of(), java.util.List.of()));

    @BeforeEach
    void setUp() {
        service = mock(AccountService.class);
        business = mock(com.waylo.authservice.client.UserBusinessClient.class);
        when(business.get(any())).thenReturn(NOTHING);
        mvc = MockMvcBuilders.standaloneSetup(new MeController(service, new com.waylo.authservice.service.AccountClosingGuard(business)))
                .setControllerAdvice(new AuthErrorAdvice()).build();
    }

    private ResultActions del(String body) throws Exception {
        var b = delete("/api/me").header("X-User-Id", id.toString());
        if (body != null) b = b.contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(b);
    }

    @Test
    void delete_success_204() throws Exception {
        del("{\"password\":\"pw\"}").andExpect(status().isNoContent());
        verify(service).deleteAccount(id, "pw");
    }

    @Test
    void delete_wrongPassword_400() throws Exception {
        doThrow(new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mevcut şifre hatalı")).when(service).deleteAccount(any(), any());
        del("{\"password\":\"bad\"}").andExpect(status().isBadRequest());
    }

    @Test
    void delete_soleOwner_422() throws Exception {
        doThrow(new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "SOLE_OWNER")).when(service).deleteAccount(any(), any());
        del("{\"password\":\"pw\"}").andExpect(status().isUnprocessableEntity());
    }

    @Test
    void d144_aPaidOrderAheadRefusesTheClosing_409WithTheList_nothingDeleted() throws Exception {
        var order = java.util.Map.<String, Object>of("orderId", UUID.randomUUID().toString(), "code", "7b573d2b", "status", "CONFIRMED");
        when(business.get(id)).thenReturn(new com.waylo.authservice.client.UserBusinessClient.Envelope(true,
                new com.waylo.authservice.client.UserBusinessClient.Business(true, java.util.List.of(order), java.util.List.of(), java.util.List.of(), java.util.List.of())));
        del("{\"password\":\"pw\"}").andExpect(status().isConflict())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.code").value("OPEN_BUSINESS"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.data.paidFuture[0].code").value("7b573d2b"));
        verifyNoInteractions(service);
    }

    @Test
    void d144_noAnswerFromPackageBooking_nothingDeleted_503() throws Exception {
        when(business.get(id)).thenThrow(new RuntimeException("down"));
        del("{\"password\":\"pw\"}").andExpect(status().isServiceUnavailable());
        verifyNoInteractions(service);
    }

    @Test
    void d144_unpaidOrdersAreCancelledAfterTheClosing() throws Exception {
        del("{\"password\":\"pw\"}").andExpect(status().isNoContent());
        var order = inOrder(service, business);
        order.verify(service).deleteAccount(id, "pw");
        order.verify(business).closeUnpaid(id);
    }

    @Test
    void delete_missingBody_400() throws Exception {
        del(null).andExpect(status().is4xxClientError());
        verifyNoInteractions(service);
    }

    @Test
    void delete_blankPassword_400() throws Exception {
        del("{\"password\":\"\"}").andExpect(status().isBadRequest());
        verifyNoInteractions(service);
    }
}
