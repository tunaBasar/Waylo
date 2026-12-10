package com.waylo.paymentservice.provider.iyzico;

import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.provider.ProviderException;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * iyzico Pazaryeri adapter (IYZICO-CONTRACT.md). Payments run on iyzico's hosted Checkout Form, so {@link #authorize} is not
 * used: the hosted checkout flow captures. Item refs are iyzico paymentTransactionIds; refs starting with
 * {@link #ZERO_ITEM_PREFIX} belong to 0 TL items that never went to iyzico and are skipped.
 */
public class IyzicoPaymentProvider implements PaymentProvider {

    public static final String NAME = "IYZICO";
    public static final String ZERO_ITEM_PREFIX = "ZERO-ITEM-";
    /** Approve answered "already approved": the money is where it should be. */
    static final String ALREADY_APPROVED = "5064";
    static final String SUB_MERCHANT_EXISTS = "2002";
    /** iyzico requires a buyer ip on refund and cancel; server-initiated calls send the service's own marker address. */
    static final String SERVER_IP = "127.0.0.1";

    private final IyzicoClient client;
    private final java.util.function.Supplier<String> platformSubMerchantKey;

    public IyzicoPaymentProvider(IyzicoClient client) {
        this(client, () -> null);
    }

    /** platformSubMerchantKey: Waylo's own ACTIVE sub-merchant (2.5), read when an item is released to the platform (4.5). */
    public IyzicoPaymentProvider(IyzicoClient client, java.util.function.Supplier<String> platformSubMerchantKey) {
        this.client = client;
        this.platformSubMerchantKey = platformSubMerchantKey;
    }

    public IyzicoClient client() { return client; }

    @Override
    public String name() { return NAME; }

    @Override
    public boolean requiresPayoutAccount() { return true; }

    @Override
    public AuthorizeResult authorize(AuthorizeRequest request) {
        throw new IllegalStateException("iyzico payments run through the hosted checkout (POST /api/payments/intents/{id}/checkout)");
    }

    @Override
    public boolean hostedCheckout() { return true; }

    static final String CF_INIT = "/payment/iyzipos/checkoutform/initialize/auth/ecom";
    static final String CF_DETAIL = "/payment/iyzipos/checkoutform/auth/ecom/detail";

    /** 3.2: Checkout Form initialize; the answer's signature (conversationId, token) is checked. */
    @Override
    public CheckoutStart startCheckout(CheckoutRequest r) {
        JsonNode node = client.post(CF_INIT, checkoutBody(r));
        String token = IyzicoClient.text(node, "token");
        String page = IyzicoClient.text(node, "paymentPageUrl");
        String conversationId = IyzicoClient.text(node, "conversationId");
        if (token == null || page == null) throw ProviderException.rejected("NO_TOKEN", "iyzico returned no checkout token");
        String signature = IyzicoClient.text(node, "signature");
        if (signature != null && !IyzicoSignature.verify(client.settings().secretKey(), signature,
                conversationId == null ? "" : conversationId, token)) {
            throw ProviderException.rejected("BAD_SIGNATURE", "iyzico checkout answer has a bad signature");
        }
        return new CheckoutStart(token, page);
    }

    static Map<String, Object> checkoutBody(CheckoutRequest r) {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("locale", "tr");
        b.put("conversationId", r.sessionId().toString());
        b.put("price", amount(r.amount()));
        b.put("paidPrice", amount(r.amount()));
        b.put("currency", r.currency());
        b.put("basketId", r.intentId().toString());
        b.put("paymentGroup", "PRODUCT");
        b.put("callbackUrl", r.callbackUrl());
        b.put("enabledInstallments", java.util.List.of(1));
        Buyer u = r.buyer();
        Map<String, Object> buyer = new LinkedHashMap<>();
        buyer.put("id", u.id().toString());
        buyer.put("name", u.name());
        buyer.put("surname", u.surname());
        buyer.put("identityNumber", u.identityNumber());
        buyer.put("email", u.email());
        buyer.put("gsmNumber", u.gsmNumber());
        buyer.put("registrationAddress", u.address());
        buyer.put("city", u.city());
        buyer.put("country", "Turkey");
        buyer.put("ip", u.ip());
        b.put("buyer", buyer);
        Map<String, Object> billing = new LinkedHashMap<>();
        billing.put("contactName", u.name() + " " + u.surname());
        billing.put("city", u.city());
        billing.put("country", "Turkey");
        billing.put("address", u.address());
        b.put("billingAddress", billing);
        java.util.List<Map<String, Object>> items = new java.util.ArrayList<>();
        for (BasketItem i : r.items()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", i.orderItemId().toString());
            m.put("name", i.name());
            m.put("category1", i.category());
            m.put("itemType", "VIRTUAL");
            m.put("price", amount(i.price()));
            m.put("subMerchantKey", i.subMerchantKey());
            m.put("subMerchantPrice", amount(i.subMerchantPrice()));
            // IYZICO-CONTRACT.md 9.1: reporting only, the withheld tax is already out of subMerchantPrice
            if (i.withholdingTax() != null && i.withholdingTax().signum() > 0) m.put("withholdingTax", amount(i.withholdingTax()));
            items.add(m);
        }
        b.put("basketItems", items);
        return b;
    }

    /** 3.3: CF retrieve by token. status=failure (declined card, unknown token) -> FAILURE with iyzico's code and text. */
    @Override
    public CheckoutResult retrieveCheckout(String token, String requestConversationId) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("locale", "tr");
        if (requestConversationId != null) body.put("conversationId", requestConversationId);
        body.put("token", token);
        JsonNode n = client.postLenient(CF_DETAIL, body);
        String status = IyzicoClient.text(n, "status");
        String paymentStatus = IyzicoClient.text(n, "paymentStatus");
        if (!"success".equals(status) && paymentStatus == null) {
            return new CheckoutResult("FAILURE", null, null, IyzicoClient.text(n, "conversationId"), IyzicoClient.text(n, "basketId"),
                    null, null, null, null, IyzicoClient.text(n, "errorCode"), IyzicoClient.text(n, "errorMessage"),
                    java.util.List.of(), true);
        }
        String paymentId = IyzicoClient.text(n, "paymentId");
        String currency = IyzicoClient.text(n, "currency");
        String basketId = IyzicoClient.text(n, "basketId");
        String conversationId = IyzicoClient.text(n, "conversationId");
        BigDecimal price = decimal(n, "price");
        BigDecimal paidPrice = decimal(n, "paidPrice");
        boolean signatureOk = IyzicoSignature.verify(client.settings().secretKey(), IyzicoClient.text(n, "signature"),
                nz(paymentStatus), nz(paymentId), nz(currency), nz(basketId), nz(conversationId),
                IyzicoSignature.price(paidPrice), IyzicoSignature.price(price), token);
        java.util.List<ItemTransaction> items = new java.util.ArrayList<>();
        JsonNode tx = n.get("itemTransactions");
        if (tx != null && tx.isArray()) {
            for (JsonNode t : tx) {
                items.add(new ItemTransaction(IyzicoClient.text(t, "itemId"), IyzicoClient.text(t, "paymentTransactionId"),
                        decimal(t, "price"), IyzicoClient.text(t, "subMerchantKey"), decimal(t, "subMerchantPrice")));
            }
        }
        BigDecimal fee = sum(decimal(n, "iyziCommissionRateAmount"), decimal(n, "iyziCommissionFee"));
        JsonNode fraud = n.get("fraudStatus");
        return new CheckoutResult(paymentStatus, fraud == null || fraud.isNull() ? null : fraud.asInt(), paymentId, conversationId,
                basketId, currency, price, paidPrice, fee, IyzicoClient.text(n, "errorCode"), IyzicoClient.text(n, "errorMessage"),
                items, signatureOk);
    }

    private static String nz(String s) { return s == null ? "" : s; }

    private static BigDecimal sum(BigDecimal a, BigDecimal b) {
        if (a == null && b == null) return null;
        return (a == null ? BigDecimal.ZERO : a).add(b == null ? BigDecimal.ZERO : b);
    }

    static BigDecimal decimal(JsonNode node, String field) {
        JsonNode v = node == null ? null : node.get(field);
        if (v == null || v.isNull()) return null;
        if (v.isNumber()) return v.decimalValue();
        String s = v.asString();
        return s == null || s.isBlank() ? null : new BigDecimal(s.trim());
    }

    @Override
    public void releaseItem(ReleaseRequest request) {
        if (isZeroItem(request.providerItemRef())) return;
        if (PLATFORM_SUB_MERCHANT.equals(request.subMerchantKey())) moveToPlatform(request);
        Map<String, Object> body = base(request.providerItemRef());
        body.put("paymentTransactionId", request.providerItemRef());
        try {
            client.post("/payment/iyzipos/item/approve", body);
        } catch (ProviderException e) {
            if (!ALREADY_APPROVED.equals(e.getCode())) throw e;
        }
    }

    /**
     * 4.5 "Alt Üye / Hak Ediş Güncelleme": the item goes to Waylo's own sub-merchant (open ticket: the platform keeps the
     * whole charge) with subMerchantPrice = item price x (1 - fee reserve rate), before it is approved.
     */
    void moveToPlatform(ReleaseRequest request) {
        String key = platformSubMerchantKey.get();
        if (key == null || key.isBlank()) {
            throw ProviderException.rejected("PLATFORM_SUB_MERCHANT_MISSING", "Waylo's own iyzico sub-merchant is not active");
        }
        BigDecimal price = request.subMerchantAmount().add(request.commissionAmount());
        BigDecimal subPrice = price.multiply(BigDecimal.ONE.subtract(client.settings().feeReserveRate()))
                .setScale(2, java.math.RoundingMode.DOWN);
        Map<String, Object> body = base(request.providerItemRef());
        body.put("paymentTransactionId", request.providerItemRef());
        body.put("subMerchantKey", key);
        body.put("subMerchantPrice", amount(subPrice));
        client.put("/payment/item", body);
    }

    /** Takes back an approval (before a refund of a released item, 4.3). */
    public void disapproveItem(String providerItemRef) {
        if (isZeroItem(providerItemRef)) return;
        Map<String, Object> body = base(providerItemRef);
        body.put("paymentTransactionId", providerItemRef);
        client.post("/payment/iyzipos/item/disapprove", body);
    }

    @Override
    public void refundItem(RefundRequest request) {
        if (isZeroItem(request.providerItemRef()) || request.amount() == null || request.amount().signum() <= 0) return;
        Map<String, Object> body = base(request.providerItemRef());
        body.put("paymentTransactionId", request.providerItemRef());
        body.put("price", amount(request.amount()));
        body.put("currency", request.currency());
        body.put("ip", SERVER_IP);
        client.post("/payment/refund", body);
    }

    @Override
    public void cancel(String providerPaymentId) {
        Map<String, Object> body = base(providerPaymentId);
        body.put("paymentId", providerPaymentId);
        body.put("ip", SERVER_IP);
        client.post("/payment/cancel", body);
    }

    /** 2.4: create; 2002 (external id exists) -> read the existing one by external id and update it. */
    @Override
    public String upsertSubMerchant(SubMerchant r, String existingKey) {
        if (existingKey != null && !existingKey.isBlank()) {
            return update(r, existingKey);
        }
        try {
            JsonNode created = client.post("/onboarding/submerchant", subMerchantBody(r, null));
            return requireKey(created);
        } catch (ProviderException e) {
            if (!SUB_MERCHANT_EXISTS.equals(e.getCode())) throw e;
        }
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("locale", "tr");
        detail.put("conversationId", "submerchant-" + r.organizationId());
        detail.put("subMerchantExternalId", r.organizationId().toString());
        String key = requireKey(client.post("/onboarding/submerchant/detail", detail));
        return update(r, key);
    }

    private String update(SubMerchant r, String key) {
        client.put("/onboarding/submerchant", subMerchantBody(r, key));
        return key;
    }

    /** Fields per subMerchantType (IYZICO-CONTRACT.md 0). Every type sends the owner's TCKN (5024). */
    static Map<String, Object> subMerchantBody(SubMerchant r, String key) {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("locale", "tr");
        b.put("conversationId", "submerchant-" + r.organizationId());
        if (key == null) {
            b.put("subMerchantExternalId", r.organizationId().toString());
            b.put("subMerchantType", r.legalForm());
        } else {
            b.put("subMerchantKey", key);
        }
        b.put("name", r.legalTitle());
        b.put("email", r.email());
        b.put("gsmNumber", r.gsmNumber());
        b.put("address", r.address());
        if (r.iban() != null) b.put("iban", r.iban());
        b.put("identityNumber", r.identityNumber());
        b.put("currency", "TRY");
        switch (r.legalForm()) {
            case "PERSONAL" -> {
                b.put("contactName", r.contactName());
                b.put("contactSurname", r.contactSurname());
            }
            case "PRIVATE_COMPANY" -> {
                b.put("taxOffice", r.taxOffice());
                b.put("legalCompanyTitle", r.legalTitle());
                if (r.taxNumber() != null) b.put("taxNumber", r.taxNumber());
            }
            case "LIMITED_OR_JOINT_STOCK_COMPANY" -> {
                b.put("taxOffice", r.taxOffice());
                b.put("taxNumber", r.taxNumber());
                b.put("legalCompanyTitle", r.legalTitle());
            }
            default -> throw new IllegalArgumentException("Unknown legal form " + r.legalForm());
        }
        return b;
    }

    private static String requireKey(JsonNode node) {
        String key = IyzicoClient.text(node, "subMerchantKey");
        if (key == null || key.isBlank()) throw ProviderException.rejected("NO_SUBMERCHANT_KEY", "iyzico returned no subMerchantKey");
        return key;
    }

    static boolean isZeroItem(String ref) {
        return ref == null || ref.startsWith(ZERO_ITEM_PREFIX);
    }

    private static Map<String, Object> base(String conversation) {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("locale", "tr");
        b.put("conversationId", conversation == null ? UUID.randomUUID().toString() : conversation);
        return b;
    }

    /** iyzico takes prices as strings with a dot. */
    static String amount(BigDecimal value) {
        return value.setScale(2, java.math.RoundingMode.UNNECESSARY).toPlainString();
    }
}
