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
