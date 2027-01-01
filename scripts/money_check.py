"""Money rule of every acceptance script (DECISIONS-3112-CONTRACT head): collected = refunded + held + released, to the kurus.

Reads the admin money view of an order (GET /api/admin/ledger/orders/{id}, PERSONA-FIXES 10.2): its totals come from
escrow_items, payment_intents and the order's ledger. "released" is everything that left the escrow towards somebody
else than the customer: commission, withholding, supplier share, service fee, open ticket and supplier settlement,
minus the platform discount. Same sum as the server's `balanced` flag, checked here on our own as well.

    import money_check
    ok, line = money_check.order(admin_token, order_id)
"""
import json
import urllib.error
import urllib.request
from decimal import Decimal

BASE = 'http://localhost:8080'


def _get(path, token):
    req = urllib.request.Request(BASE + path, headers={'Authorization': 'Bearer ' + token})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body = json.loads(r.read() or b'{}')
            return r.status, body.get('data', body) if isinstance(body, dict) else body
    except urllib.error.HTTPError as e:
        return e.code, None


def _d(v):
    return Decimal(str(v if v is not None else 0)).quantize(Decimal('0.01'))


def totals(admin_token, order_id):
    """(collected, refunded, held, released, server_balanced) or None when the money view is not there."""
    s, m = _get(f'/api/admin/ledger/orders/{order_id}', admin_token)
    if s != 200 or not isinstance(m, dict):
        return None
    t = m.get('totals') or {}
    released = (_d(t.get('commission')) + _d(t.get('withholding')) + _d(t.get('supplierShare')) + _d(t.get('serviceFee'))
                + _d(t.get('openTicket')) + _d(t.get('supplierSettlement')) - _d(t.get('platformDiscount'))
                + _d(t.get('splitPending')))  # D145 follow-up: paid shares of an open split wait on their own account
    return _d(t.get('collected')), _d(t.get('refunded')), _d(t.get('stillHeld')), released, bool(m.get('balanced'))


def order(admin_token, order_id):
    """(ok, text) for one order: the sum holds to the kurus and the server says balanced."""
    t = totals(admin_token, order_id)
    if t is None:
        return False, f'no money view for order {order_id}'
    collected, refunded, held, released, server = t
    ok = collected == refunded + held + released and server
    return ok, (f'collected {collected} = refunded {refunded} + held {held} + released {released}'
                f' (server balanced={server})')


def orders(admin_token, order_ids):
    """(ok, text) over several orders, each one must balance on its own."""
    lines, ok = [], True
    for oid in order_ids:
        o, line = order(admin_token, oid)
        ok = ok and o
        lines.append(f'{oid[:8]}: {line}')
    return ok, '; '.join(lines)
