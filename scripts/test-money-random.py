#!/usr/bin/env python3
"""Random money walk (hog 01.01.2027): one seed drives ~40 random steps over the gateway API, and after EVERY step the money
invariants of the whole run are checked. Tonight ten changes touched money, each with its own script; this tries them together.

  python3 scripts/test-money-random.py --selftest            # invariants against synthetic cases, no network
  python3 scripts/test-money-random.py --plan --seed 7       # prints the step plan of a seed, no network
  python3 scripts/test-money-random.py --live [--seed N] [--steps 40] [--keep]   # ONLY in a window hog names

The seed is printed first; the same seed gives the same plan (the live run can still differ where the stack answers
differently, e.g. sold out: the step is then recorded as SKIP with the reason). On a failure: seed, the steps so far and
the order with its money view are printed, exit 1.

Accounts: money-<seed>-<n>@walkthrough.dev (registered here, removed at the end with their orders, as test-car-order.py
does). Own hotel company (hotel_helper) for redeem and the payout; car, bus, tour and own flight use what is published.
No global setting is changed. Invariants (money_check and the admin views, read-only SQL only for points):
  I1 per order: collected = refunded + held + released (+ open ticket), and the server says balanced
  I2 per payer: sum of payments = collected, sum of their refunds = refunded, no payer refunded more than he paid
  I3 per company touched: payable >= 0 unless owed is shown, and the balance reconciles with SUPPLIER_PAYABLE
  I4 month end of this month: every row adds up (closing and sales rule), totals match the ledger, no red row
  I5 loyalty points of every customer never negative
  I6 the customer's order page (total, refunded per item) equals the ledger (collected, refunded)
Car return with extras runs on test-car-return's own car company, company cancel on test-tours' own agency (a departure
the run created). Not driven: the bus company cancel (test-bus has no reusable fixture yet). Not driven: the Duffel seat refund (the test-duffel
fixtures leave orders behind, hog 01.01.2027).
"""
import argparse
import datetime
import importlib.util
import json
import pathlib
import random
import secrets
import sys
import traceback
import uuid
from decimal import Decimal

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

D0 = Decimal('0.00')


def dec(v):
    return Decimal(str(v if v is not None else 0)).quantize(Decimal('0.01'))


# ----------------------------------------------------------------------------------------------- invariants (pure)

def inv_order(view):
    """I1. view = GET /api/admin/ledger/orders/{id} data. Returns a list of problems (empty = fine)."""
    t = view.get('totals') or {}
    released = (dec(t.get('commission')) + dec(t.get('withholding')) + dec(t.get('supplierShare')) + dec(t.get('serviceFee'))
                + dec(t.get('openTicket')) + dec(t.get('supplierSettlement')) - dec(t.get('platformDiscount'))
                + dec(t.get('splitPending')))  # "Bölüşmede bekleyen": paid shares of an open split
    collected, refunded, held = dec(t.get('collected')), dec(t.get('refunded')), dec(t.get('stillHeld'))
    out = []
    if collected != refunded + held + released:
        out.append(f'I1 collected {collected} != refunded {refunded} + held {held} + released {released}')
    if not view.get('balanced'):
        out.append(f"I1 server balanced=false difference {view.get('difference')}")
    for k in ('collected', 'refunded', 'stillHeld'):
        if dec(t.get(k)) < 0:
            out.append(f'I1 {k} negative {t.get(k)}')
    return out


def inv_payers(view):
    """I2. Payments that captured money: their sum is collected, their refunds are refunded, none refunded above its amount."""
    t = view.get('totals') or {}
    live = [p for p in view.get('payments') or [] if p.get('status') not in ('REQUIRES_PAYMENT', 'FAILED', 'CANCELLED', 'PROCESSING')]
    out = []
    paid = sum((dec(p.get('amount')) for p in live), D0)
    back = sum((dec(p.get('refundedAmount')) for p in live), D0)
    if live and paid != dec(t.get('collected')):
        out.append(f"I2 payments {paid} != collected {t.get('collected')}")
    if back != dec(t.get('refunded')):
        out.append(f"I2 payer refunds {back} != refunded {t.get('refunded')}")
    for p in live:
        if dec(p.get('refundedAmount')) > dec(p.get('amount')):
            out.append(f"I2 payer {str(p.get('payerId'))[:8]} refunded {p.get('refundedAmount')} > paid {p.get('amount')}")
    return out


def inv_balance(org, view):
    """I3. view = GET /api/admin/organizations/{org}/payout-balance data."""
    out = []
    for b in view.get('balances') or []:
        if dec(b.get('payable')) < 0:
            out.append(f"I3 {org[:8]} {b.get('currency')} payable negative {b.get('payable')}")
        if not b.get('reconciles'):
            out.append(f"I3 {org[:8]} {b.get('currency')} balance does not reconcile with SUPPLIER_PAYABLE")
    return out


def _k(v):
    return int((dec(v) * 100).to_integral_value())


def inv_month_end(st):
    """I4. st = GET /api/admin/month-end?month=... data."""
    out = []
    for r in st.get('rows') or []:
        who = (r.get('legalTitle') or str(r.get('organizationId')))[:30]
        closing = _k(r['opening']) + _k(r['released']) - _k(r['ledgerDebits']) + _k(r['adjustments']) - _k(r['reservedForPayout'])
        if closing != _k(r['closing']):
            out.append(f'I4 {who}: opening + movements {closing / 100} != closing {r["closing"]}')
        if 'salesAddUp' in r and not r['salesAddUp']:
            out.append(f'I4 {who}: sales - commission - withholding != released')
        if r.get('balanced') is False:
            out.append(f"I4 {who}: closing {r['closing']} != company balance {r.get('partnerBalance')}")
    for t in st.get('totals') or []:
        if not t.get('matchesLedger'):
            out.append(f"I4 total {t.get('currency')} does not match the ledger")
    return out


def inv_points(who, points):
    """I5."""
    return [f'I5 {who} points negative {points}'] if points is not None and int(points) < 0 else []


def inv_page(order, view):
    """I6. order = GET /api/orders/{id} as the customer; the page's total and item refunds against the ledger."""
    t = view.get('totals') or {}
    out = []
    if order.get('status') in ('CONFIRMED', 'CANCELLED') and dec(t.get('collected')) > 0:
        fee = sum((dec(p.get('serviceFeeAmount')) for p in view.get('payments') or []
                   if p.get('status') not in ('REQUIRES_PAYMENT', 'FAILED', 'CANCELLED', 'PROCESSING')), D0)
        total = dec(order.get('totalAmount'))
        if total != dec(t.get('collected')) and total + fee != dec(t.get('collected')):
            out.append(f"I6 page total {total} (+ fee {fee}) != collected {t.get('collected')}")
    page_back = sum((dec(i.get('refundAmount')) for i in order.get('items') or []
                     if i.get('cancelOutcome') == 'REFUND' and i.get('refundAmount')), D0)
    if page_back != dec(t.get('refunded')):
        out.append(f"I6 page refunds {page_back} != ledger refunded {t.get('refunded')}")
    return out


# ----------------------------------------------------------------------------------------------------- the plan

ACTIONS = [  # (name, weight)
    ('book', 9), ('pay', 8), ('split', 3), ('decline', 2), ('abandon', 1), ('cancel_item', 3), ('cancel_order', 3),
    ('change_date', 2), ('redeem', 3), ('payout', 1), ('car_return', 2), ('company_cancel', 2),
]
VERTICALS = ['HOTEL', 'BUS', 'CAR', 'TOUR', 'FLIGHT']


def plan(seed, steps):
    """The random choices of a run, fixed by the seed: (action, options) per step. The live run binds them to real orders."""
    rnd = random.Random(seed)
    out = [('book', {'verticals': ['HOTEL'], 'promo': False, 'points': False})]  # the first step always makes an order
    for _ in range(steps - 1):
        a = rnd.choices([n for n, _ in ACTIONS], [w for _, w in ACTIONS])[0]
        opt = {'pick': rnd.random()}
        if a == 'book':
            k = rnd.choice([1, 1, 1, 2, 2, 3])
            opt.update({'verticals': rnd.sample(VERTICALS, k), 'promo': rnd.random() < 0.3, 'points': rnd.random() < 0.25,
                        'inside_free': rnd.random() < 0.7, 'for_split': rnd.random() < 0.35})
        elif a == 'split':
            opt['people'] = rnd.randint(2, 10)
            opt['declines'] = rnd.random() < 0.3
        elif a == 'change_date':
            opt['days'] = rnd.choice([1, 2, 7])
        elif a == 'payout':
            opt['share'] = rnd.choice([Decimal('0.5'), Decimal('1')])
        out.append((a, opt))
    return out


# ------------------------------------------------------------------------------------------------------ live run

def _load(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


class Failure(Exception):
    pass


class Run:
    def __init__(self, seed, steps, keep):
        self.seed, self.steps, self.keep = seed, steps, keep
        self.cr = _load('test_car_return', 'test-car-return.py')  # its own car company fixture (D3112 1: return with extras)
        self.co = self.cr.co  # call/data/err/psql/register/login/cleanup lists, shared with the car fixture
        import hotel_helper
        import money_check  # noqa: F401  (same sum as inv_order, kept for the reader)
        import passenger_identity
        self.hh, self.pid = hotel_helper, passenger_identity
        self.rnd = random.Random(seed * 7919 + 1)
        self.log = []
        self.orders = []   # dicts: id, owner, status(PENDING/PAID/SPLIT/ABANDONED/CANCELLED), verticals, payers
        self.orgs = set()
        self.customers = []
        self.friends = set()
        import split_helper
        self.split_helper = split_helper

    # --- helpers
    def call(self, m, p, body=None, tok=None, headers=None):
        s, b, _ = self.co.call(m, p, body, tok, headers=headers)
        return s, b

    def data(self, b):
        return self.co.data(b)

    def step(self, line):
        self.log.append(line)
        print(f'  {len(self.log):>2}. {line}')

    def setup(self):
        co = self.co
        admin_mail, admin_pw = co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
        self.admin = co.login(admin_mail, admin_pw)
        pw = 'Mr!' + secrets.token_hex(8)
        for n in range(11):  # an owner and up to 9 others for a split of 10
            email = f'money-{self.seed}-{n}@walkthrough.dev'
            co.register(email, pw)
            co.psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{email}'")  # test accounts, no mail round trip
            self.customers.append({'email': email, 'tok': co.login(email, pw)})
        partner_mail = f'money-{self.seed}-partner@walkthrough.dev'
        co.register(partner_mail, pw)
        co.psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{partner_mail}'")
        self.partner = co.login(partner_mail, pw)
        self.org = self.hh.make_org(co, self.admin, self.partner, f'MoneyRandom{self.seed}')
        co.created_orgs.append(self.org)
        self.orgs.add(self.org)
        self.nights = self.hh.nights_from(1, 30)  # tomorrow (inside the 2-day cancel window = outside the free time) to +30
        self.hotel = self.hh.make_hotel(co, self.admin, self.partner, self.org, self.nights, allotment=30, amount=1234.56, label='MR')
        self.car = self.cr.Fixture()  # car company, one vehicle, own customers with licences
        self.orgs.add(self.car.org)
        self.car_days = 0
        # own tour agency and tour (test-tours' fixture, sharing our clean-up lists): company cancel of a departure
        self.tt = _load('test_tours', 'test-tours.py')
        self.tt.co = self.co
        self.tour = self.tt.Fixture()
        self.tour_ok = bool(self.tt.part_agency(self.tour) and self.tt.part_tour(self.tour))
        if self.tour_ok:
            self.orgs.add(self.tour.org)
        self.tour_days = 60
        # promo: a platform-funded 10 % campaign scoped to the OWN hotel (never a demo company), one code (as test-tours)
        now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).replace(tzinfo=None)
        iso = lambda d: d.strftime('%Y-%m-%dT%H:%M:%S')  # noqa: E731
        self.promo = f'MR{self.seed}{secrets.token_hex(2)}'.upper()
        s, b = self.call('POST', '/api/admin/campaigns', {'name': 'test-money-random ' + self.promo, 'vertical': 'HOTEL', 'scopeOrgId': self.org,
                                                          'discountType': 'PERCENTAGE', 'discountValue': 10,
                                                          'startAt': iso(now - datetime.timedelta(hours=1)), 'endAt': iso(now + datetime.timedelta(days=2)),
                                                          'fundedBy': 'PLATFORM', 'description': 'test-money-random'}, self.admin)
        cid = (self.data(b) or (b if isinstance(b, dict) else {}) or {}).get('id')  # the campaign answer is not always wrapped
        if cid:
            self.tt.campaigns.append(cid)
        s2, _ = self.call('POST', '/api/admin/promo-codes', {'campaignId': cid, 'codes': [
            {'code': self.promo, 'validFrom': iso(now - datetime.timedelta(hours=1)), 'validUntil': iso(now + datetime.timedelta(days=2))}]}, self.admin)
        self.promo_ok = bool(cid) and s2 in (200, 201)
        print(f'promo {self.promo}: campaign {s}, code {s2}')
        # points for every customer; the promo code comes after the tour fixture (its campaign list cleans it up)
        for c in self.customers:
            uid = self.sub(c['tok'])
            self.call('POST', f'/api/customers/{uid}/loyalty/adjustments', {'points': 3000, 'reason': 'test-money-random',
                                                                            'requestKey': f'mr-{self.seed}-{uid}'}, self.admin)

    @staticmethod
    def sub(tok):
        import base64
        p = tok.split('.')[1]
        return json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4)))['sub']

    # --- items of the verticals
    def item(self, v, inside_free, tok):
        if v == 'HOTEL':
            ci = self.nights[self.rnd.randrange(10, 24)] if inside_free else self.nights[0]
            co = self.hh.next_day(ci)
            q = self.hh.quote(self.co, tok, self.hotel, ci, co)
            return ({'vertical': 'HOTEL', 'quoteId': q['quoteId']}, self.org) if q.get('quoteId') else (None, 'no hotel quote')
        if v == 'TOUR':
            s, b = self.call('GET', '/api/tours?page=0&size=20')
            for t in (self.data(b) or {}).get('items') or []:
                s2, d = self.call('GET', f"/api/tours/{t['id']}")
                for dep in (self.data(d) or {}).get('departures') or []:
                    if dep.get('state') == 'OPEN' and (dep.get('free') or 0) > 2 and dep['date'] > datetime.date.today().isoformat():
                        trav = [{'firstName': 'Para', 'lastName': 'Test', 'identityType': 'TCKN',
                                 'identityNumber': self.pid.tckn(secrets.randbelow(10 ** 8)), 'birthDate': '1985-03-04'}]
                        return ({'vertical': 'TOUR', 'contactPhone': '+905320000000', 'contactEmail': 'tur@example.test',
                                 'tour': {'departureId': dep['id'], 'singleRooms': 0, 'travellers': trav}}, None)
            return None, 'no open tour departure'
        if v == 'CAR':
            d = datetime.date.today() + datetime.timedelta(days=self.rnd.randint(15, 40))
            s, b = self.call('GET', f'/api/car-offers/city?city=Antalya&pickupAt={d}T10:00:00&returnAt={d + datetime.timedelta(days=2)}T10:00:00&driverAge=30')
            offers = self.data(b) or []
            if not offers:
                return None, 'no car offer'
            o = offers[0]
            self.co.ensure_driver_licence(tok, self.admin)
            return ({'vertical': 'CAR', 'pickupBranchId': o['pickupBranchId'], 'returnBranchId': o['returnBranchId'],
                     'category': o['category'], 'transmission': o['transmission'],
                     'pickupAt': f'{d}T10:00:00', 'returnAt': f'{d + datetime.timedelta(days=2)}T10:00:00',
                     'driverAge': 30}, o.get('organizationId'))
        if v == 'FLIGHT':
            d = datetime.date.today() + datetime.timedelta(days=self.rnd.randint(30, 40))
            s, b = self.call('GET', f'/api/flight-offers?from=ADB&to=IST&date={d}&adults=1')
            offers = [o for o in (self.data(b) or []) if (o.get('supplier') or 'INTERNAL') != 'DUFFEL']
            if not offers:
                return None, 'no own flight offer'
            p = {'firstName': 'Para', 'lastName': 'Test', 'type': 'ADULT', **self.pid.flight_identity(), 'nationality': 'TR'}
            return ({'vertical': 'FLIGHT', 'offerId': offers[0]['offerId'], 'flightPassengers': [p]}, None)
        return None, f'{v} is booked alone (own endpoint), not in a package'

    def bus_trip(self):
        return self.co.psql('bus_db', "SELECT tr.id FROM trips tr WHERE tr.status = 'PUBLISHED' AND tr.departure_at > now() + interval '7 days' "
                                      "ORDER BY tr.departure_at LIMIT 1")

    def bus_item(self):
        trip = self.bus_trip()
        if not trip:
            return None, 'no bus trip'
        seat = self.rnd.randint(1, 40)
        return ({'vertical': 'BUS', 'tripId': trip, 'fromSeq': 0, 'toSeq': 1, 'contactPhone': '+90 532 000 00 00',
                 'contactEmail': 'yolcu@example.test', 'kvkkConsent': True,
                 'passengers': [{'seatNo': seat, 'name': 'Para Test', 'gender': 'MALE', 'identityType': 'TCKN',
                                 'identityNumber': self.pid.tckn(seat * 1000 + secrets.randbelow(999)), 'birthDate': '1985-03-04'}]}, None)

    def bus_order(self, tok):
        row = self.co.psql('bus_db', "SELECT tr.id FROM trips tr WHERE tr.status = 'PUBLISHED' AND tr.departure_at > now() + interval '7 days' "
                                     "ORDER BY tr.departure_at LIMIT 1")
        if not row:
            return None, 'no bus trip'
        seat = self.rnd.randint(1, 40)
        body = {'tripId': row, 'fromSeq': 0, 'toSeq': 1, 'contactPhone': '+90 532 000 00 00', 'contactEmail': 'yolcu@example.test',
                'kvkkConsent': True, 'passengers': [{'seatNo': seat, 'name': 'Para Test', 'gender': 'MALE', 'identityType': 'TCKN',
                                                     'identityNumber': self.pid.tckn(seat * 1000 + self.seed % 1000), 'birthDate': '1985-03-04'}]}
        s, b = self.call('POST', '/api/orders/bus', body, tok)
        o = self.data(b) or {}
        return (o, None) if o.get('id') else (None, f'bus order {s} {self.co.err(b)}')

    # --- actions
    def pick(self, opt, states, where=lambda o: True):
        cands = [o for o in self.orders if o['status'] in states and where(o)]
        return cands[int(opt['pick'] * len(cands))] if cands else None

    def do_book(self, opt):
        owner = self.customers[self.rnd.randrange(0, 3)]
        verts = opt['verticals']
        if verts == ['BUS']:
            o, why = self.bus_order(owner['tok'])
            if not o:
                return self.step(f'SKIP book BUS: {why}')
            return self.register(o, owner, ['BUS'], 'bus')
        items, orgs, skipped = [], set(), []
        for v in verts:
            if v == 'BUS':
                it, why = self.bus_item()
                if it:
                    items.append(it)
                else:
                    skipped.append(why)
                continue
            it, org = self.item(v, opt.get('inside_free', True), owner['tok'])
            if it:
                items.append(it)
                if org:
                    orgs.add(org)
            else:
                skipped.append(org)
        if not items:
            return self.step(f"SKIP book {verts}: {'; '.join(skipped)}")
        body = {'items': items}
        if opt.get('promo') and self.promo_ok:
            body['promoCode'] = self.promo
        if opt.get('points'):
            body['loyaltyPoints'] = 500
        s, b = self.call('POST', '/api/orders/package', body, owner['tok'])
        o = self.data(b) or {}
        if not o.get('id'):
            return self.step(f"SKIP book {[i['vertical'] for i in items]}: {s} {self.co.err(b)}")
        self.orgs |= orgs
        self.register(o, owner, [i['vertical'] for i in items], f"package promo={'promoCode' in body} points={'loyaltyPoints' in body} for_split={opt.get('for_split', False)}"
                      + (f" (left out: {'; '.join(skipped)})" if skipped else ''), opt.get('for_split', False))

    def register(self, o, owner, verts, what, for_split=False):
        self.co.order_ids.append(o['id'])
        self.orders.append({'id': o['id'], 'owner': owner, 'status': 'PENDING', 'verticals': verts, 'payers': [owner], 'for_split': for_split})
        self.step(f"book {'+'.join(verts)} {what} -> order {o['id'][:8]} {o.get('totalAmount')}")

    def pay_intent(self, order, tok, token='TEST_OK'):
        s, b = self.call('POST', f"/api/payments/orders/{order['id']}/intent", None, tok)
        i = self.data(b) or {}
        s2, b2 = self.call('POST', f"/api/payments/intents/{i.get('id')}/confirm", {'paymentToken': token}, tok)
        return s2

    def do_pay(self, opt):
        o = self.pick(opt, ('PENDING',), lambda o: not o.get('for_split'))
        if not o:
            return self.step('SKIP pay: no unpaid order')
        s = self.pay_intent(o, o['owner']['tok'])
        o['status'] = 'PAID' if s == 200 else o['status']
        self.step(f"pay {o['id'][:8]} -> {s}")

    def do_decline(self, opt):
        o = self.pick(opt, ('PENDING',))
        if not o:
            return self.step('SKIP decline: no unpaid order')
        s = self.pay_intent(o, o['owner']['tok'], 'TEST_DECLINE')
        self.step(f"decline card {o['id'][:8]} -> {s} (nothing may be charged)")

    def do_abandon(self, opt):
        o = self.pick(opt, ('PENDING',))
        if not o:
            return self.step('SKIP abandon: no unpaid order')
        o['status'] = 'ABANDONED'  # left to expire; cleaned up at the end. Nothing may be charged meanwhile.
        self.step(f"abandon {o['id'][:8]} (left unpaid)")

    def do_split(self, opt):
        o = self.pick(opt, ('PENDING',), lambda o: o.get('for_split')) or self.pick(opt, ('PENDING',))
        if not o:
            return self.step('SKIP split: no unpaid order')
        others = [c for c in self.customers if c is not o['owner']][:opt['people'] - 1]
        for c in others:  # a split is only between friends (SPLIT_NOT_FRIENDS): befriend once per pair
            key = frozenset((o['owner']['email'], c['email']))
            if key not in self.friends:
                self.friends.add(key) if self.split_helper.make_friends(o['owner']['tok'], c['tok'], c['email']) else None
        s, b = self.call('POST', f"/api/orders/{o['id']}/split", {'participantIds': [self.sub(c['tok']) for c in others]}, o['owner']['tok'])
        if s not in (200, 201):
            return self.step(f"SKIP split {o['id'][:8]} into {opt['people']}: {s} {self.co.err(b)}")
        v = self.data(self.call('GET', f"/api/orders/{o['id']}/split", tok=o['owner']['tok'])[1]) or {}
        by = {self.sub(c['tok']): c for c in self.customers}
        results = []
        for n, sh in enumerate(v.get('shares') or []):
            c = by.get(sh.get('participantId'))
            if not c:
                continue
            if c is not o['owner']:
                if opt['declines'] and n == len(v['shares']) - 1:
                    results.append(self.call('POST', f"/api/orders/{o['id']}/split/shares/{sh['shareId']}/decline", {}, c['tok'])[0])
                    continue
                self.call('POST', f"/api/orders/{o['id']}/split/shares/{sh['shareId']}/accept", {}, c['tok'])
            s, i = self.call('POST', f"/api/orders/{o['id']}/split/shares/{sh['shareId']}/payment-intent", {}, c['tok'])
            iid = (self.data(i) or {}).get('intentId') or (self.data(i) or {}).get('id')  # the share answer says intentId
            results.append(self.call('POST', f'/api/payments/intents/{iid}/confirm', {'paymentToken': 'TEST_OK'}, c['tok'])[0])
        o['status'] = 'SPLIT'
        o['payers'] = [by[sh['participantId']] for sh in v.get('shares') or [] if sh.get('participantId') in by]
        self.step(f"split {o['id'][:8]} into {len(v.get('shares') or [])} (one declines={opt['declines']}) -> {results}")

    def do_cancel_item(self, opt):
        o = self.pick(opt, ('PAID', 'SPLIT'))
        if not o:
            return self.step('SKIP cancel item: no paid order')
        full = self.data(self.call('GET', f"/api/orders/{o['id']}", tok=o['owner']['tok'])[1]) or {}
        live = [i for i in full.get('items') or [] if not i.get('cancelOutcome')]
        if len(live) < 2:
            return self.do_cancel_order(opt, o)
        it = live[int(opt['pick'] * len(live))]
        s, b = self.call('POST', f"/api/orders/{o['id']}/items/{it['id']}/cancel", {}, o['owner']['tok'])
        self.step(f"cancel item {it.get('vertical')} of {o['id'][:8]} -> {s} {self.co.err(b) or ''}")

    def do_cancel_order(self, opt, o=None):
        o = o or self.pick(opt, ('PAID', 'SPLIT', 'PENDING'))
        if not o:
            return self.step('SKIP cancel order: none')
        s, b = self.call('POST', f"/api/orders/{o['id']}/cancel", {}, o['owner']['tok'])
        if s == 200:
            o['status'] = 'CANCELLED'
        self.step(f"cancel order {o['id'][:8]} -> {s} {self.co.err(b) or ''}")

    def do_change_date(self, opt):
        o = self.pick(opt, ('PAID',), lambda o: o['verticals'] == ['HOTEL'])
        if not o:
            return self.step('SKIP change date: no paid hotel-only order')
        full = self.data(self.call('GET', f"/api/orders/{o['id']}", tok=o['owner']['tok'])[1]) or {}
        hotel = next((i for i in full.get('items') or [] if i.get('vertical') == 'HOTEL' and not i.get('cancelOutcome')), None)
        if not hotel:
            return self.step('SKIP change date: hotel item cancelled')
        opts = self.data(self.call('GET', f"/api/orders/{o['id']}/items/{hotel['id']}/date-change", tok=o['owner']['tok'])[1])
        # a new order for the new dates first (D138: the change moves money from the old order to the new one)
        ci = self.hh.next_day(self.hh.next_day(hotel.get('checkIn') or self.nights[0]))
        q = self.hh.quote(self.co, o['owner']['tok'], self.hotel, ci, self.hh.next_day(ci))
        if not q.get('quoteId'):
            return self.step(f'SKIP change date: no quote for {ci} ({opts})')
        s, b = self.call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': q['quoteId']}]}, o['owner']['tok'])
        new = self.data(b) or {}
        if not new.get('id'):
            return self.step(f'SKIP change date: new order {s}')
        self.co.order_ids.append(new['id'])
        s, b = self.call('POST', f"/api/orders/{o['id']}/items/{hotel['id']}/date-change", {'newOrderId': new['id']}, o['owner']['tok'])
        ch = self.data(b) or {}
        if s not in (200, 201):
            self.orders.append({'id': new['id'], 'owner': o['owner'], 'status': 'PENDING', 'verticals': ['HOTEL'], 'payers': [o['owner']]})
            return self.step(f"change date {o['id'][:8]} refused: {s} {self.co.err(b)} (options {json.dumps(opts, default=str)[:160]})")
        paid = self.pay_intent({'id': new['id']}, o['owner']['tok'])
        s2, b2 = self.call('POST', f"/api/orders/date-changes/{ch.get('id')}/complete", {'seenRefund': ch.get('refund')}, o['owner']['tok'])
        self.orders.append({'id': new['id'], 'owner': o['owner'], 'status': 'PAID' if paid == 200 else 'PENDING', 'verticals': ['HOTEL'],
                            'payers': [o['owner']]})
        self.step(f"change date {o['id'][:8]} -> new {new['id'][:8]}: start {s}, pay {paid}, complete {s2} {self.co.err(b2) or ''}")

    def do_redeem(self, opt):
        o = self.pick(opt, ('PAID', 'SPLIT'), lambda o: 'HOTEL' in o['verticals'])
        if not o:
            return self.step('SKIP redeem: no paid order of the own hotel')
        vs = self.data(self.call('GET', f"/api/orders/{o['id']}/vouchers", tok=o['owner']['tok'])[1]) or []
        v = next((x for x in vs if (x.get('supplierOrganizationId') in (None, self.org)) and x.get('status') != 'REDEEMED'), None)
        if not v:
            return self.step(f"SKIP redeem {o['id'][:8]}: no open voucher")
        if v.get('voucherId'):  # own test order: the stay starts later, open the voucher now (test-car-return.scan does the same)
            self.co.psql('package_booking_db', f"UPDATE vouchers SET valid_from = now() - interval '1 hour' WHERE id='{v['voucherId']}'")
        payload = v.get('shortCode') if opt['pick'] < 0.5 and v.get('shortCode') else (v.get('qrPayload') or v.get('payload'))
        s, b = self.call('POST', f'/api/partner/organizations/{self.org}/vouchers/redeem', {'payload': payload}, self.partner)
        self.step(f"redeem {'short code' if payload == v.get('shortCode') else 'QR'} {o['id'][:8]} -> {s} {self.co.err(b) or ''}")

    def do_car_return(self, opt):
        f = self.car
        s, o = f.order(self.car_days)
        self.car_days += 2
        item = (o.get('items') or [{}])[0].get('id')
        if not (o.get('id') and f.pay(o['id'])):
            return self.step(f'SKIP car return: own car order {s}')
        owner = {'email': 'car-fixture', 'tok': f.tok['cust']}
        self.orders.append({'id': o['id'], 'owner': owner, 'status': 'PAID', 'verticals': ['CAR'], 'payers': [owner]})
        s1, _ = f.scan(o['id'], item)
        rental = f.rental(item)
        extras = [{'type': 'FUEL', 'amount': round(50 + opt['pick'] * 400, 2), 'note': 'yakıt'}, {'type': 'KM', 'amount': 120}]
        s2, b, _ = f.record(rental, {'returnedAt': self.cr.now_iso(), 'pickupOdometer': 1000, 'returnOdometer': 1500, 'pickupFuel': 8,
                                     'returnFuel': 4, 'condition': 'NO_DAMAGE', 'note': '', 'charges': extras, 'photoIds': []})
        state = self.cr.wait_escrow(item, 'RELEASED', 30)
        self.step(f"car return with extras {[e['amount'] for e in extras]} order {o['id'][:8]}: scan {s1}, record {s2}, escrow {state}")

    def do_company_cancel(self, opt):
        """The agency cancels a departure of its own tour (never a demo one) after a customer paid: full refund."""
        if not self.tour_ok:
            return self.step('SKIP company cancel: own tour fixture not ready')
        f, tt = self.tour, self.tt
        self.tour_days += 1
        dep = tt.departure(f, f.tour, self.tour_days, capacity=6)
        owner = self.customers[self.rnd.randrange(0, 3)]
        trav = [{'firstName': 'Para', 'lastName': 'Test', 'identityType': 'TCKN', 'identityNumber': self.pid.tckn(secrets.randbelow(10 ** 8)),
                 'birthDate': '1985-03-04'}]
        body = {'items': [{'vertical': 'TOUR', 'contactPhone': '+905320000000', 'contactEmail': 'tur@example.test',
                           'tour': {'departureId': dep, 'singleRooms': 0, 'travellers': trav}}]}
        if opt['pick'] < 0.5 and self.promo_ok:
            body['promoCode'] = self.promo
        s, b = self.call('POST', '/api/orders/package', body, owner['tok'])
        o = self.data(b) or {}
        if not o.get('id'):
            return self.step(f'SKIP company cancel: tour order {s} {self.co.err(b)}')
        self.co.order_ids.append(o['id'])
        paid = self.pay_intent(o, owner['tok'])
        self.orders.append({'id': o['id'], 'owner': owner, 'status': 'PAID' if paid == 200 else 'PENDING', 'verticals': ['TOUR'], 'payers': [owner]})
        s2, b2 = self.call('POST', f.P + f'/tours/{f.tour}/departures/{dep}/cancel', {'reason': 'Rehber hastalandı'}, f.tok['agency'])
        self.step(f"company cancel: agency cancels its departure of order {o['id'][:8]} (promo={'promoCode' in body}): pay {paid}, cancel {s2} {self.co.err(b2) or ''}")

    def do_payout(self, opt):
        base = f'/api/partner/organizations/{self.org}/bank-account'
        acct = self.data(self.call('GET', base, tok=self.partner)[1])
        if not acct or acct.get('status') != 'VERIFIED':
            bban = '00061' + ''.join(str(int(c, 16) % 10) for c in uuid.uuid4().hex[:16]) + '0'
            iban = f'TR{98 - int(bban + "292700") % 97:02d}{bban}'
            acct = self.data(self.call('PUT', base, {'accountHolderName': 'Money Random Test', 'iban': iban}, self.partner)[1]) or {}
            self.call('POST', f"/api/admin/bank-accounts/{acct.get('id')}/verify", {}, self.admin)
        bal = self.data(self.call('GET', f'/api/admin/organizations/{self.org}/payout-balance', tok=self.admin)[1]) or {}
        try_amount = next((dec(b.get('payable')) for b in bal.get('balances') or [] if b.get('currency') == 'TRY'), D0)
        amount = (try_amount * opt['share']).quantize(Decimal('0.01'))
        if amount <= 0:
            return self.step('SKIP payout: nothing payable yet')
        s, b = self.call('POST', f'/api/partner/organizations/{self.org}/payouts', {'currency': 'TRY', 'amount': str(amount)}, self.partner,
                         headers={'Idempotency-Key': f'mr-{self.seed}-{len(self.log)}'})
        p = self.data(b) or {}
        s2 = self.call('POST', f"/api/admin/payouts/{p.get('id')}/approve", {}, self.admin)[0] if p.get('id') else None
        over = self.call('POST', f'/api/partner/organizations/{self.org}/payouts', {'currency': 'TRY', 'amount': str(try_amount + 1)},
                         self.partner, headers={'Idempotency-Key': f'mr-{self.seed}-{len(self.log)}-over'})[0]
        self.step(f'payout {amount} of {try_amount}: request {s}, approve {s2}; one above the balance -> {over} (must be refused)')
        if over in (200, 201):
            raise Failure('a payout above the balance was accepted')

    # --- invariants after every step
    def check(self):
        problems = []
        for o in self.orders:
            s, b = self.call('GET', f"/api/admin/ledger/orders/{o['id']}", tok=self.admin)
            view = self.data(b)
            if s == 404 or view is None:
                if o['status'] in ('PAID', 'SPLIT'):
                    problems.append(f"order {o['id'][:8]} paid but has no money view ({s})")
                continue
            for p in inv_order(view) + inv_payers(view):
                problems.append(f"order {o['id'][:8]}: {p}")
            if o['status'] in ('ABANDONED', 'PENDING') and dec((view.get('totals') or {}).get('collected')) > 0 and o['status'] == 'ABANDONED':
                problems.append(f"order {o['id'][:8]}: abandoned but collected {(view.get('totals') or {}).get('collected')}")
            page = self.data(self.call('GET', f"/api/orders/{o['id']}", tok=o['owner']['tok'])[1]) or {}
            for p in inv_page(page, view):
                problems.append(f"order {o['id'][:8]}: {p}")
        for org in sorted(self.orgs):
            view = self.data(self.call('GET', f'/api/admin/organizations/{org}/payout-balance', tok=self.admin)[1]) or {}
            problems += inv_balance(org, view)
        month = datetime.date.today().strftime('%Y-%m')
        st = self.data(self.call('GET', f'/api/admin/month-end?month={month}', tok=self.admin)[1]) or {}
        problems += inv_month_end(st)
        for c in self.customers:
            pts = (self.data(self.call('GET', '/api/customers/me/loyalty', tok=c['tok'])[1]) or {}).get('points')
            problems += inv_points(c['email'], pts)
        return problems

    def go(self):
        print(f'seed {self.seed}, {self.steps} steps')
        try:
            self.setup()
            for n, (a, opt) in enumerate(plan(self.seed, self.steps), 1):
                getattr(self, 'do_' + a)(opt)
                problems = self.check()
                if problems:
                    raise Failure('\n    '.join(problems))
            print(f'PASS seed {self.seed}: {len(self.log)} steps, invariants held after every step')
            return 0
        except Failure as f:
            print(f'\nFAIL seed {self.seed} after step {len(self.log)}:\n    {f}\nSteps:')
            for n, line in enumerate(self.log, 1):
                print(f'  {n:>2}. {line}')
            for o in self.orders[-3:]:
                print(json.dumps(self.data(self.call('GET', f"/api/admin/ledger/orders/{o['id']}", tok=self.admin)[1]), default=str)[:1500])
            return 1
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            print(f'ERROR seed {self.seed} after step {len(self.log)} (repeat with --seed {self.seed})')
            return 2
        finally:
            if not self.keep:
                try:
                    if getattr(self, 'tt', None):
                        self.tt.cleanup()  # tours, departures, holds, campaigns; then test-car-order's lists (shared)
                    self.cr.cleanup()  # test-car-return's clean-up: returns and cases first, then test-car-order's
                except Exception as e:  # noqa: BLE001
                    print(f'cleanup failed: {e} (tag: money-{self.seed}-*)')


# ----------------------------------------------------------------------------------------------------- self test

def selftest():
    ok = True

    def expect(name, got, want_problem):
        nonlocal ok
        good = bool(got) == want_problem
        ok &= good
        print(('PASS ' if good else 'FAIL ') + name + ('' if good else f' -> {got}'))

    fine = {'balanced': True, 'totals': {'collected': 1000, 'refunded': 200, 'stillHeld': 300, 'commission': 50, 'withholding': 4.17,
                                         'supplierShare': 445.83, 'serviceFee': 0, 'openTicket': 0, 'supplierSettlement': 0, 'platformDiscount': 0},
            'payments': [{'payerId': 'a', 'status': 'PARTIALLY_REFUNDED', 'amount': 600, 'refundedAmount': 200, 'serviceFeeAmount': 0},
                         {'payerId': 'b', 'status': 'AUTHORIZED', 'amount': 400, 'refundedAmount': 0, 'serviceFeeAmount': 0},
                         {'payerId': 'c', 'status': 'FAILED', 'amount': 400, 'refundedAmount': 0}]}
    expect('I1 a balanced order passes', inv_order(fine), False)
    expect('I1 a kuruş missing is found', inv_order({**fine, 'totals': {**fine['totals'], 'stillHeld': 299.99}}), True)
    expect('I1 the server flag counts too', inv_order({**fine, 'balanced': False}), True)
    expect('I2 payers add up (a failed card is not counted)', inv_payers(fine), False)
    bad = {**fine, 'payments': [{'payerId': 'a', 'status': 'REFUNDED', 'amount': 100, 'refundedAmount': 300}]}
    expect('I2 a payer refunded above his share is found', inv_payers(bad), True)
    expect('I3 a negative or unreconciled balance is found',
           inv_balance('o' * 36, {'balances': [{'currency': 'TRY', 'payable': 10, 'reconciles': False}]}), True)
    expect('I3 a fine balance passes', inv_balance('o' * 36, {'balances': [{'currency': 'TRY', 'payable': 10, 'reconciles': True}]}), False)
    row = {'legalTitle': 'Bus Test', 'opening': 0, 'released': 911.67, 'ledgerDebits': 0, 'adjustments': 0, 'reservedForPayout': 0,
           'closing': 911.67, 'salesAddUp': True, 'balanced': None}
    expect('I4 Okan\'s fixed row passes', inv_month_end({'rows': [row], 'totals': [{'currency': 'TRY', 'matchesLedger': True}]}), False)
    expect('I4 Okan\'s old row is found', inv_month_end({'rows': [{**row, 'salesAddUp': False}], 'totals': []}), True)
    expect('I4 a red running-month row is found', inv_month_end({'rows': [{**row, 'balanced': False}], 'totals': []}), True)
    expect('I5 negative points are found', inv_points('x', -1), True)
    page = {'status': 'CONFIRMED', 'totalAmount': 1000, 'items': [{'cancelOutcome': 'REFUND', 'refundAmount': 200}, {'cancelOutcome': None}]}
    expect('I6 the page equals the ledger', inv_page(page, fine), False)
    expect('I6 a refund the page does not show is found (seat refund, goodwill)',
           inv_page({**page, 'items': [{'cancelOutcome': None}]}, fine), True)
    p1, p2 = plan(42, 40), plan(42, 40)
    same = json.dumps(p1, default=str) == json.dumps(p2, default=str)
    ok &= same and len(p1) == 40 and p1[0][0] == 'book'
    print(('PASS ' if same else 'FAIL ') + 'the same seed gives the same 40-step plan')
    kinds = {a for a, _ in plan(1, 400)}
    every = kinds == {n for n, _ in ACTIONS}
    ok &= every
    print(('PASS ' if every else 'FAIL ') + f'every action is reachable ({sorted(kinds)})')
    return 0 if ok else 1


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--seed', type=int, default=None)
    ap.add_argument('--steps', type=int, default=40)
    ap.add_argument('--plan', action='store_true')
    ap.add_argument('--selftest', action='store_true')
    ap.add_argument('--live', action='store_true', help='read-write on the running stack: only in a window hog names')
    ap.add_argument('--keep', action='store_true')
    ap.add_argument('--remove-seed', type=int, default=None, help='clean up what an interrupted run of that seed left')
    a = ap.parse_args()
    if a.selftest:
        sys.exit(selftest())
    if a.remove_seed is not None:
        cr = _load('test_car_return', 'test-car-return.py')
        co = cr.co
        tag = f'money-{a.remove_seed}-'
        co.created_emails += co.psql('auth_db', f"SELECT email FROM users WHERE email LIKE '{tag}%@walkthrough.dev'").split()
        ids = co.psql('auth_db', f"SELECT id FROM users WHERE email LIKE '{tag}%@walkthrough.dev'").split()
        if ids:
            q = ','.join("'" + i + "'" for i in ids)
            co.order_ids += co.psql('package_booking_db', f'SELECT id FROM orders WHERE customer_id IN ({q})').split()
        co.created_orgs += co.psql('auth_db', f"SELECT id FROM organizations WHERE name LIKE 'MoneyRandom{a.remove_seed}-%'").split()
        print(f'removing {len(co.created_emails)} accounts, {len(co.order_ids)} orders, {len(co.created_orgs)} companies of seed {a.remove_seed}')
        cr.cleanup()
        sys.exit(0)
    seed = a.seed if a.seed is not None else secrets.randbelow(10 ** 6)
    if a.plan or not a.live:
        print(f'seed {seed} (plan only; --live runs it on the stack)')
        for n, (act, opt) in enumerate(plan(seed, a.steps), 1):
            print(f'  {n:>2}. {act} {json.dumps(opt, default=str)}')
        sys.exit(0)
    sys.exit(Run(seed, a.steps, a.keep).go())


if __name__ == '__main__':
    main()
