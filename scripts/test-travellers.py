#!/usr/bin/env python3
"""Live check of SAVED-TRAVELLERS-CONTRACT.md (D114) against the running stack: two fresh customers, create, list,
update, /used, duplicate 409, bad TCKN 422, another customer's id 404, delete. Prints PASS/FAIL and "RESULT n/m".

  python3 scripts/test-travellers.py
"""
import importlib.util
import pathlib
import secrets
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('car_order', HERE / 'test-car-order.py')
car = importlib.util.module_from_spec(spec)
spec.loader.exec_module(car)
call, data, err, psql = car.call, car.data, car.err, car.psql
sys.path.insert(0, str(HERE))
from passenger_identity import flight_identity  # noqa: E402  valid generated TCKN

results = []


def check(name, ok, detail=None):
    results.append((name, bool(ok)))
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok or detail is None else f'  -> {str(detail)[:300]}'))


def customer():
    sfx = uuid.uuid4().hex[:10]
    email, pw = f'yolcular-{sfx}@example.test', 'Trv1' + secrets.token_urlsafe(16)
    car.register(email, pw)
    psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{email}'")
    return email, pw


def main():
    a, b = customer(), customer()
    time.sleep(13)  # crm learns new customers from auth events
    ta, tb = car.login(*a), car.login(*b)
    base = '/api/customers/me/travellers'

    s, r, _ = call('GET', base, token=ta)
    check('empty list 200', s == 200 and data(r) == [], (s, r))
    ident = flight_identity()
    ayse = {'firstName': 'Ayşe', 'lastName': 'Yılmaz', 'gender': 'FEMALE', 'birthDate': '1990-04-12', 'nationality': 'TR',
            **ident}
    s, r, _ = call('POST', base, ayse, ta)
    t1 = data(r) or {}
    check('create 201 with masked identity', s == 201 and t1.get('maskedIdentity', '').endswith(ident['identityNumber'][-4:])
          and t1.get('identityNumber') == ident['identityNumber'], (s, err(r), t1))
    s, r, _ = call('POST', base, {'firstName': 'Can', 'lastName': 'Yılmaz', 'gender': 'MALE', 'birthDate': '2018-06-01',
                                  'nationality': 'TR'}, ta)
    t2 = data(r) or {}
    check('child without identity 201', s == 201, (s, err(r)))
    s, r, _ = call('POST', base, ayse, ta)
    check('same name and birth date 409 TRAVELLER_EXISTS', s == 409 and err(r) == 'TRAVELLER_EXISTS', (s, err(r)))
    s, r, _ = call('POST', base, {**ayse, 'firstName': 'Ece', 'identityNumber': '12345678901'}, ta)
    check('bad TCKN 422 TRAVELLER_INVALID', s == 422 and err(r) == 'TRAVELLER_INVALID', (s, err(r), r))
    s, r, _ = call('POST', f'{base}/{t2.get("id")}/used', None, ta)
    check('/used 204', s == 204, (s, err(r)))
    s, r, _ = call('GET', base, token=ta)
    names = [t.get('firstName') for t in (data(r) or [])]
    check('list sorted by last use first', s == 200 and names[:2] == ['Can', 'Ayşe'], names)
    s, r, _ = call('PUT', f'{base}/{t1.get("id")}', {**ayse, 'lastName': 'Kaya'}, ta)
    check('update 200', s == 200 and (data(r) or {}).get('lastName') == 'Kaya', (s, err(r)))
    s, r, _ = call('GET', base, token=tb)
    check("another customer sees none of them", s == 200 and data(r) == [], (s, r))
    s, r, _ = call('PUT', f'{base}/{t1.get("id")}', ayse, tb)
    check("another customer's id 404", s == 404, (s, err(r)))
    s, r, _ = call('DELETE', f'{base}/{t1.get("id")}', None, tb)
    check("another customer cannot delete (404)", s == 404, (s, err(r)))
    s, r, _ = call('DELETE', f'{base}/{t1.get("id")}', None, ta)
    check('delete 204', s == 204, (s, err(r)))
    s, r, _ = call('GET', base, token=ta)
    check('one traveller left', s == 200 and len(data(r) or []) == 1, data(r))
    logged = psql('crm_db', "SELECT count(*) FROM travellers WHERE identity_number IS NOT NULL")
    print(f'  travellers with an identity number in crm_db: {logged}')
    s, r, _ = call('GET', base)
    check('guest 401', s == 401, s)

    passed = sum(1 for _, ok in results if ok)
    print(f'\nRESULT {passed}/{len(results)}')
    sys.exit(0 if passed == len(results) else 1)


if __name__ == '__main__':
    main()
