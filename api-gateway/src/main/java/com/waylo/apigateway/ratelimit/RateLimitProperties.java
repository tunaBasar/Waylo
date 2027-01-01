package com.waylo.apigateway.ratelimit;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("waylo.gateway")
public class RateLimitProperties {

    /** Honor X-Forwarded-For for the client IP. Off by default because the header is spoofable. */
    private boolean trustForwardedFor = false;
    private int loginPerMinute = 10;
    private int registerPerMinute = 5;
    private int forgotPasswordPerMinute = 3;
    private int resendVerificationPerMinute = 3;
    private int refreshPerMinute = 30;
    private int orderCreatePerMinute = 30;
    private int voucherRedeemPerMinute = 30;
    /** Code and token checks and the Google sign-in (abuse check 01.01.2027: these had no per-address limit). */
    private int verifyEmailPerMinute = 10;
    private int resetPasswordPerMinute = 10;
    private int googlePerMinute = 10;
    /** GET /api/trip-ideas (D141): each request asks hotel, bus and flight. */
    private int tripIdeasPerMinute = 20;

    public boolean isTrustForwardedFor() { return trustForwardedFor; }
    public void setTrustForwardedFor(boolean v) { this.trustForwardedFor = v; }
    public int getLoginPerMinute() { return loginPerMinute; }
    public void setLoginPerMinute(int v) { this.loginPerMinute = v; }
    public int getRegisterPerMinute() { return registerPerMinute; }
    public void setRegisterPerMinute(int v) { this.registerPerMinute = v; }
    public int getForgotPasswordPerMinute() { return forgotPasswordPerMinute; }
    public void setForgotPasswordPerMinute(int v) { this.forgotPasswordPerMinute = v; }
    public int getResendVerificationPerMinute() { return resendVerificationPerMinute; }
    public void setResendVerificationPerMinute(int v) { this.resendVerificationPerMinute = v; }
    public int getRefreshPerMinute() { return refreshPerMinute; }
    public void setRefreshPerMinute(int v) { this.refreshPerMinute = v; }
    public int getOrderCreatePerMinute() { return orderCreatePerMinute; }
    public void setOrderCreatePerMinute(int v) { this.orderCreatePerMinute = v; }
    public int getVoucherRedeemPerMinute() { return voucherRedeemPerMinute; }
    public void setVoucherRedeemPerMinute(int v) { this.voucherRedeemPerMinute = v; }
    public int getVerifyEmailPerMinute() { return verifyEmailPerMinute; }
    public void setVerifyEmailPerMinute(int v) { this.verifyEmailPerMinute = v; }
    public int getResetPasswordPerMinute() { return resetPasswordPerMinute; }
    public void setResetPasswordPerMinute(int v) { this.resetPasswordPerMinute = v; }
    public int getGooglePerMinute() { return googlePerMinute; }
    public void setGooglePerMinute(int v) { this.googlePerMinute = v; }
    public int getTripIdeasPerMinute() { return tripIdeasPerMinute; }
    public void setTripIdeasPerMinute(int v) { this.tripIdeasPerMinute = v; }
}
