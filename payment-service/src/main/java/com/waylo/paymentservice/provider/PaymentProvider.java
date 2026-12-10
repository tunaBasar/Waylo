package com.waylo.paymentservice.provider;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Payment provider port. Callers (PaymentIntentService, EscrowService) only know this interface.
 * Shaped after iyzico Pazaryeri so the real adapter drops in without changing callers:
 * <ul>
 *   <li>authorize = payment with per item {@code subMerchantKey} + {@code subMerchantPrice}; funds are captured into the
 *       provider's protected pool (escrow) and returned per item as an item ref (iyzico paymentTransactionId)</li>
 *   <li>releaseItem = item approval (money moves to the sub merchant, provider keeps the commission share)</li>
 *   <li>refundItem = item refund (only valid before approval)</li>
 *   <li>cancel = void a whole payment (iyzico same-day cancel)</li>
 * </ul>
 * Implementations must be idempotent per {@code idempotencyKey} / item ref and throw {@link ProviderException} on failure.
 */
public interface PaymentProvider {

    /**
     * Sub-merchant key placeholder for "Waylo itself" (IYZICO-CONTRACT.md 2.5, 4.5): an item released with it is moved to
     * Waylo's own sub-merchant before approval (open ticket, paid-supplier settlement). TEST only logs it.
     */
    String PLATFORM_SUB_MERCHANT = "WAYLO-PLATFORM";

    /** Provider code stored on the intent and returned to clients, e.g. TEST or IYZICO. */
    String name();

    /** True when every supplier needs an ACTIVE row in supplier_payout_accounts (real marketplaces). TEST fabricates keys. */
    boolean requiresPayoutAccount();

    AuthorizeResult authorize(AuthorizeRequest request);

    void releaseItem(ReleaseRequest request);

    void refundItem(RefundRequest request);

    void cancel(String providerPaymentId);

    /**
     * IYZICO-CONTRACT.md 2.4: creates the organisation's sub-merchant (existingKey null) or updates it, returns its key.
     * TEST answers TEST-SUBMERCHANT-&lt;org&gt; without a call.
     */
    String upsertSubMerchant(SubMerchant request, String existingKey);

    // ---------------------------------------------------------------------------------------------------------------
    // Hosted payment page (IYZICO-CONTRACT.md 3): the card is taken on the provider's page, the result is read back by token.
    // ---------------------------------------------------------------------------------------------------------------

    /** True: checkoutMode HOSTED_PAGE (IYZICO, TEST hosted mode); false: TEST_BUTTONS and confirm. */
    default boolean hostedCheckout() { return false; }

    default CheckoutStart startCheckout(CheckoutRequest request) {
        throw new UnsupportedOperationException(name() + " has no hosted checkout");
    }

    default CheckoutResult retrieveCheckout(String token, String conversationId) {
        throw new UnsupportedOperationException(name() + " has no hosted checkout");
    }

    /** One basket line: price is the item's part of this payment plus its service-fee part (3.2). */
    /** withholdingTax: e-ticaret stopajı of the item, sent to iyzico for its reports only; subMerchantPrice is already net. */
    record BasketItem(UUID orderItemId, String name, String category, BigDecimal price, String subMerchantKey,
                      BigDecimal subMerchantPrice, BigDecimal withholdingTax) {
        public BasketItem(UUID orderItemId, String name, String category, BigDecimal price, String subMerchantKey,
                          BigDecimal subMerchantPrice) {
            this(orderItemId, name, category, price, subMerchantKey, subMerchantPrice, null);
        }
    }

    /** identityNumber is a secret: toString never prints it (nor phone, e-mail or address). */
    record Buyer(UUID id, String name, String surname, String identityNumber, String email, String gsmNumber,
                 String address, String city, String ip) {
        @Override
        public String toString() { return "Buyer[id=" + id + "]"; }
    }

    /** sessionId is the provider conversationId, intentId the basketId. */
    record CheckoutRequest(UUID sessionId, UUID intentId, BigDecimal amount, String currency, String callbackUrl, Buyer buyer,
                           List<BasketItem> items) {}

    /** paymentPageUrl may be relative (TEST hosted mode: /api/payments/test-checkout/{sessionId}). */
    record CheckoutStart(String token, String paymentPageUrl) {}

    record ItemTransaction(String itemId, String paymentTransactionId, BigDecimal price, String subMerchantKey,
                           BigDecimal subMerchantPrice) {}

    /**
     * paymentStatus SUCCESS, FAILURE or anything else (not finished). fraudStatus 1 approved, 0 review, -1 rejected.
     * signatureValid: the provider's response signature checked (TEST: always true).
     */
    record CheckoutResult(String paymentStatus, Integer fraudStatus, String paymentId, String conversationId, String basketId,
                          String currency, BigDecimal price, BigDecimal paidPrice, BigDecimal fee, String errorCode,
                          String errorMessage, List<ItemTransaction> items, boolean signatureValid) {
        public boolean success() { return "SUCCESS".equals(paymentStatus); }
        public boolean failure() { return "FAILURE".equals(paymentStatus); }
    }

    /** Sub-merchant data. identityNumber, taxNumber and iban are secrets: toString never prints them. */
    record SubMerchant(UUID organizationId, String legalForm, String legalTitle, String contactName, String contactSurname,
                       String identityNumber, String taxOffice, String taxNumber, String address, String email,
                       String gsmNumber, String iban) {
        @Override
        public String toString() {
            return "SubMerchant[organizationId=" + organizationId + ", legalForm=" + legalForm + "]";
        }
    }

    /**
     * @param paymentToken opaque token produced by the provider's client side (never raw card data). TEST: TEST_OK or TEST_DECLINE.
     */
    record AuthorizeRequest(UUID intentId, UUID orderId, UUID customerId, BigDecimal amount, String currency,
                            String paymentToken, String idempotencyKey, List<ItemAllocation> items) {}

    /** subMerchantPrice = what the supplier receives on release (gross minus commission). */
    record ItemAllocation(UUID orderItemId, String subMerchantKey, BigDecimal grossAmount, BigDecimal subMerchantPrice) {}

    /** On success providerPaymentId and itemRefs (orderItemId -> provider item ref) are set, else failureCode. */
    record AuthorizeResult(boolean success, String providerPaymentId, String failureCode, Map<UUID, String> itemRefs) {
        public static AuthorizeResult ok(String providerPaymentId, Map<UUID, String> itemRefs) {
            return new AuthorizeResult(true, providerPaymentId, null, itemRefs);
        }
        public static AuthorizeResult declined(String failureCode) {
            return new AuthorizeResult(false, null, failureCode, Map.of());
        }
    }

    record ReleaseRequest(String providerPaymentId, String providerItemRef, String subMerchantKey,
                          BigDecimal subMerchantAmount, BigDecimal commissionAmount, String currency) {}

    record RefundRequest(String providerPaymentId, String providerItemRef, BigDecimal amount, String currency) {}
}
