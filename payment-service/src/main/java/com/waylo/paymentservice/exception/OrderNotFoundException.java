package com.waylo.paymentservice.exception;

/** 404 with a business error code (PERSONA-FIXES-CONTRACT 10.2: ORDER_NOT_FOUND). */
public class OrderNotFoundException extends RuntimeException {

    private final String code;

    public OrderNotFoundException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() { return code; }
}
