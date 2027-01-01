package com.waylo.notificationservice.service;

/**
 * Mail sending. DECISIONS-3112 9.3: the auth mails take the recipient's language ("tr", "en" or null = Turkish); the
 * methods without it send Turkish.
 */
public interface EmailService {
    void sendVerificationEmail(String to, String name, String verificationToken, String language);
    void sendPasswordResetEmail(String to, String name, String resetToken, String language);
    void sendWelcomeEmail(String to, String name, String language);
    void sendEmailChangeNotice(String to, String name, String language);

    /**
     * D72: mails a 6-digit code (no link). purpose is VERIFY_EMAIL, RESET_PASSWORD or CHANGE_EMAIL.
     */
    void sendEmailCode(String to, String name, String purpose, String code, String language);

    /**
     * D144 3: account notices: PASSWORD_CHANGED, EMAIL_CHANGED (to the old address, `detail` = the new address) and
     * ACCOUNT_CLOSED, each with what to do when it was not the owner.
     */
    void sendAccountNotice(String to, String name, String kind, String detail, String language);

    default void sendVerificationEmail(String to, String name, String verificationToken) { sendVerificationEmail(to, name, verificationToken, null); }
    default void sendPasswordResetEmail(String to, String name, String resetToken) { sendPasswordResetEmail(to, name, resetToken, null); }
    default void sendWelcomeEmail(String to, String name) { sendWelcomeEmail(to, name, null); }
    default void sendEmailChangeNotice(String to, String name) { sendEmailChangeNotice(to, name, null); }
    default void sendEmailCode(String to, String name, String purpose, String code) { sendEmailCode(to, name, purpose, code, null); }

    void sendGenericEmail(String to, String subject, String htmlContent);

    /** Outcome of a delivery attempt. SUPPRESSED = reserved/test domain or invalid address, nothing was sent. */
    enum Delivery { SENT, SUPPRESSED }

    /** Sends in the shared layout, its fixed texts and lang attribute in the given language. Throws on SMTP failure. */
    Delivery deliver(String to, String subject, String htmlContent, String language);

    /** Sends and reports what happened. Throws on SMTP failure so the caller can record FAILED. */
    default Delivery deliver(String to, String subject, String htmlContent) { return deliver(to, subject, htmlContent, null); }
}
