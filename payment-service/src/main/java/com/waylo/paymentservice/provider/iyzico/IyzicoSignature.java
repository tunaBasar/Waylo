package com.waylo.paymentservice.provider.iyzico;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.HexFormat;

/**
 * iyzico IYZWSv2 request authorization and response signature check (IYZICO-CONTRACT.md 0). Pure, static. Never logs or
 * returns the secret key.
 */
public final class IyzicoSignature {

    private IyzicoSignature() {}

    /** hex(HMAC-SHA256(secretKey, rnd + uriPath + body)); uriPath without host and query. */
    public static String requestSignature(String secretKey, String rnd, String uriPath, String body) {
        return hmacHex(secretKey, rnd + uriPath + (body == null ? "" : body));
    }

    /** Value of the Authorization header: "IYZWSv2 " + base64("apiKey:..&randomKey:..&signature:.."). */
    public static String authorization(String apiKey, String secretKey, String rnd, String uriPath, String body) {
        String signature = requestSignature(secretKey, rnd, uriPath, body);
        String plain = "apiKey:" + apiKey + "&randomKey:" + rnd + "&signature:" + signature;
        return "IYZWSv2 " + Base64.getEncoder().encodeToString(plain.getBytes(StandardCharsets.UTF_8));
    }

    /** hex(HMAC-SHA256(secretKey, values joined with ":")). */
    public static String responseSignature(String secretKey, String... values) {
        return hmacHex(secretKey, String.join(":", values));
    }

    /** Constant-time check of a response signature. False for a missing signature. */
    public static boolean verify(String secretKey, String signature, String... values) {
        if (signature == null || signature.isBlank()) return false;
        byte[] expected = responseSignature(secretKey, values).getBytes(StandardCharsets.US_ASCII);
        return MessageDigest.isEqual(expected, signature.trim().toLowerCase(java.util.Locale.ROOT).getBytes(StandardCharsets.US_ASCII));
    }

    /** Price as iyzico signs it: trailing zeros removed, plain notation (50.00 -> 50, 10.50 -> 10.5). */
    public static String price(BigDecimal value) {
        if (value == null) return "";
        BigDecimal s = value.stripTrailingZeros();
        if (s.scale() < 0) s = s.setScale(0);
        return s.toPlainString();
    }

    /** Same, for a price that came back as text. */
    public static String price(String value) {
        if (value == null || value.isBlank()) return "";
        return price(new BigDecimal(value.trim()));
    }

    private static String hmacHex(String secretKey, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secretKey.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC failed");
        }
    }
}
