package com.waylo.authservice.service;

/** D72: a new code was asked for within 60 seconds of the previous one. Mapped to 429 CODE_RESEND_TOO_SOON. */
public class CodeResendTooSoonException extends RuntimeException {

    public static final String CODE = "CODE_RESEND_TOO_SOON";

    private final long secondsLeft;

    public CodeResendTooSoonException(long secondsLeft) {
        super("Yeni kod için " + secondsLeft + " saniye bekleyin.");
        this.secondsLeft = secondsLeft;
    }

    public long getSecondsLeft() {
        return secondsLeft;
    }
}
