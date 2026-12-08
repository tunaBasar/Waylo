# GOOGLE-SIGNIN contract (D74)

User decision 08.12 (K12-B): "Google ile giriş" on web and Android; iOS later. The OAuth client IDs come from the
user's Google Cloud project (`GOOGLE_CLIENT_ID` for web; an Android client ID after EAS is linked, D85). Everything is
built behind configuration: with an empty client ID the button is not shown and the endpoint answers 404.

Rules for the worker: CLAUDE.md Agent working rules; tests written, never run (static checks only through heavy.sh);
edit files only with the edit/write tools; no commit; new Flyway migrations only; one bean constructor per class;
compose files get added lines only; never print secrets; Turkish texts with correct letters.

## 1. Backend (auth-service)

1.1 `POST /api/auth/google {idToken, rememberMe}` (public, under the rate-limited `/api/auth/**` route). Verify the
Google ID token signature with Google's JWKS (cached), `iss` in {accounts.google.com, https://accounts.google.com},
`aud` equal to one of the configured client IDs (`waylo.auth.google.client-ids`, env `GOOGLE_CLIENT_ID` and
`GOOGLE_ANDROID_CLIENT_ID`), `exp` in the future, `email_verified` true.
1.2 Account rules: a linked Google subject signs in that user. Else a user with the same e-mail (case-insensitive)
gets the subject linked and signs in (the e-mail is proven by Google, so the account counts as verified). Else a new
CUSTOMER account is created (verified, no password, name from the token, Turkish-letter safe) and the welcome flow runs
as for a normal registration. Disabled or deleted accounts are refused like a password login. New migration: table
`user_identities (user_id, provider, subject unique per provider, email_at_link, created_at)`.
1.3 Response: the same body as login, with the refresh lifetime of USER-DECISIONS-0812 §6 (`rememberMe`).
1.4 Users without a password can set one through "Şifremi unuttum" (code flow) and can unlink Google only when a
password exists (settings: "Google bağlantısını kaldır").
1.5 Trust and linking (architect review 08.12, D90; replaces the e-mail part of 1.2). Google's guide "Verify the
Google ID token": Google is authoritative for an address only for @gmail.com, or when `email_verified` is true and
`hd` is set (a Workspace account); otherwise a password or another challenge is recommended, because the address was
verified once when the Google account was created and may have changed hands since. Rules:
- authoritative(e) = `email_verified` true and (domain gmail.com or googlemail.com, or `hd` non-empty and equal to the
  e-mail's domain, case-insensitive). Expose `hd` on the verified identity.
- Google sign-in and linking are for customer accounts (role USER) only. Any other role, linked or matched by e-mail,
  is refused: `GOOGLE_NOT_FOR_ROLE` "Bu hesap Google ile giriş kullanamaz. Lütfen şifrenizle giriş yapın."
- Linked subject: signs in (deleted and locked accounts refused as today).
- Not linked, a user with the same e-mail exists: if not authoritative, no automatic link: 409
  `GOOGLE_LINK_NEEDS_PASSWORD` "Bu e-posta ile kayıtlı bir hesabınız var. Şifrenizle giriş yapıp Hesap ayarlarından
  Google'ı bağlayabilirsiniz." If authoritative and the account is verified: link and sign in. If authoritative and
  the account is NOT verified: link, mark verified, clear the password and revoke every refresh token of the user
  (pre-account-takeover defence: whoever set that password never proved the mailbox), then sign in; the owner can set
  a password through "Şifremi unuttum".
- No user with that e-mail: authoritative creates the customer as in 1.2; otherwise 422 `GOOGLE_EMAIL_NOT_TRUSTED`
  "Bu Google hesabının e-posta adresi doğrulanamadı. Lütfen e-posta adresinizle kayıt olun."
- Linking while signed in: `POST /api/me/google {idToken}` (customer only) links the subject to the current user
  whatever the Google e-mail is; a subject already linked to another user gives 409 `GOOGLE_ALREADY_LINKED`. Web
  settings show "Google hesabını bağla" (official button) when not linked and the feature is on.
- Tests: gmail, googlemail, hd equal to the domain, hd absent with a custom domain, hd of another domain, staff role
  refused (linked and by e-mail), unverified account linked with password cleared and refresh tokens revoked, no
  automatic link without authority, no creation without authority, link while signed in, subject linked elsewhere.

## 2. Web

Google Identity Services button "Google ile devam et" on login and register (official button, light and dark),
loaded only when `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set (compose passes `GOOGLE_CLIENT_ID` to the frontend build as an
added line). The credential goes to the endpoint; errors in Turkish ("Google ile giriş yapılamadı. Lütfen tekrar
deneyin."). The "Beni hatırla" checkbox applies.

## 3. Android (Expo)

Prepared but hidden: `expo-auth-session` Google provider (or the maintained Google sign-in library if it fits SDK 58
better), button shown only when `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` is set. Needs a development build after EAS is
linked; not testable in Expo Go. iOS: no button.

## 4. Done when

Tests: token verification (bad signature, wrong aud, expired, unverified e-mail), link to existing user, new user
creation, disabled user refused, feature off gives 404, unlink rule. Web unit test: button hidden without the ID.
Mobile jest: button hidden without the ID.
