package com.waylo.authservice.domain;

/** D72: what an e-mailed 6-digit code is for. */
public enum EmailCodePurpose {
    VERIFY_EMAIL,
    RESET_PASSWORD,
    CHANGE_EMAIL
}
