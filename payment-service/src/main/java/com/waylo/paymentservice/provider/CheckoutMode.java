package com.waylo.paymentservice.provider;

/**
 * IYZICO-CONTRACT.md 3.1: checkoutMode of an intent, from its provider code. IYZICO is always HOSTED_PAGE; TEST is
 * HOSTED_PAGE only in the TEST hosted mode (3.7), which {@link PaymentProviderConfig} records here at start-up (the mode is
 * process-wide, like the provider itself).
 */
public final class CheckoutMode {

    public static final String TEST_BUTTONS = "TEST_BUTTONS";
    public static final String HOSTED_PAGE = "HOSTED_PAGE";

    private static volatile boolean testHosted;

    private CheckoutMode() {}

    static void setTestHosted(boolean value) { testHosted = value; }

    public static String of(String provider) {
        if (TestPaymentProvider.NAME.equals(provider)) return testHosted ? HOSTED_PAGE : TEST_BUTTONS;
        return HOSTED_PAGE;
    }
}
