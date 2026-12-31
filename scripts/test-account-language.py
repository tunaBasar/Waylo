#!/usr/bin/env python3
"""Live acceptance of DECISIONS-3112-CONTRACT.md 9.3 (account language).

  - register with language "en-GB" stores "en"; an unknown device language stores nothing (null, no error)
  - PUT /api/me/language tr / en, the profile shows it; "de" or an empty value is 400
  - /internal/users/** is not reachable through the gateway, with or without a token
No money moves in this script.

  python3 scripts/test-account-language.py
"""
import importlib.util
import pathlib
import secrets
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err


def register(email, pw, language):
    s, b, _ = call('POST', '/api/auth/register', {'firstName': 'Dil', 'lastName': 'Test', 'email': email, 'password': pw,
                                                  'language': language})
    if s in (200, 201):
        co.created_emails.append(email)
    return s


def lang_in_db(email):
    return psql('auth_db', f"SELECT coalesce(language, 'NULL') FROM users WHERE email='{email}'")


def main():
    tag = uuid.uuid4().hex[:8]
    e1, e2, pw = f'lang-en-{tag}@example.test', f'lang-xx-{tag}@example.test', 'La1' + secrets.token_urlsafe(16)
    check('register with en-GB', register(e1, pw, 'en-GB') in (200, 201))
    check('register with en-GB stores en', lang_in_db(e1) == 'en', lang_in_db(e1))
    time.sleep(13)
    check('register with an unknown language is not an error', register(e2, pw, 'xx') in (200, 201))
    check('an unknown language stores nothing', lang_in_db(e2) == 'NULL', lang_in_db(e2))
    psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e1}'")
    tok = co.login(e1, pw)
    me = data(call('GET', '/api/me', token=tok)) or {}
    check('the profile shows en', me.get('language') == 'en', me.get('language'))
    s, b, _ = call('PUT', '/api/me/language', {'language': 'tr'}, tok)
    check('PUT tr is 200 and answers the profile', s == 200 and (data(b) or {}).get('language') == 'tr', (s, data(b)))
    check('the profile shows tr afterwards', (data(call('GET', '/api/me', token=tok)) or {}).get('language') == 'tr')
    for bad in ('de', '', 'TR-tr'):
        s, b, _ = call('PUT', '/api/me/language', {'language': bad}, tok)
        check(f'PUT {bad!r} is 400', s == 400, (s, b))
    check('the refused values changed nothing', lang_in_db(e1) == 'tr', lang_in_db(e1))
    s, _, _ = call('PUT', '/api/me/language', {'language': 'en'})
    check('without a token: 401', s == 401, s)
    uid = psql('auth_db', f"SELECT id FROM users WHERE email='{e1}'")
    for token in (None, tok):
        s, b, _ = call('GET', f'/internal/users/{uid}/language', token=token)
        check(f"/internal/users is not reachable through the gateway ({'token' if token else 'no token'})",
              s in (401, 403, 404) and "'userId'" not in str(b), (s, b))
        s, b, _ = call('GET', f'/api/internal/users/{uid}/language', token=token)
        check('nor under /api/internal', s in (401, 403, 404) and "'userId'" not in str(b), s)


if __name__ == '__main__':
    try:
        main()
    finally:
        co.cleanup()
    failed = [n for n, ok in co.results if not ok]
    print(f"\nRESULT: {len(co.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
