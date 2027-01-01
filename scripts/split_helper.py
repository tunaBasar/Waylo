"""Split purchase for acceptance scripts: two customers become friends, the owner splits an order with the friend, both
accept and each pays the own share with the test card (TEST_OK). Own small HTTP client, so it works with every script.

    import split_helper
    split_helper.make_friends(owner_token, friend_token, friend_email)
    ok, split = split_helper.split_and_pay(owner_token, friend_token, friend_id, order_id)
"""
import json
import time
import urllib.error
import urllib.request

BASE = 'http://localhost:8080'


def _call(method, path, body=None, token=None):
    h = {'Content-Type': 'application/json'}
    if token:
        h['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None,
                                 method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            b = r.read()
            j = json.loads(b) if b else {}
            return r.status, (j.get('data', j) if isinstance(j, dict) else j), j
    except urllib.error.HTTPError as e:
        b = e.read()
        try:
            j = json.loads(b)
        except ValueError:
            j = {}
        return e.code, (j.get('data') if isinstance(j, dict) else None), j


def make_friends(owner_token, friend_token, friend_email):
    """True when the friend accepted the owner's request (idempotent enough for a fresh pair).

    The request always answers 202, also for an address without a customer yet (the crm customer is created from the auth
    event, a moment after registration), so the friend's own list decides, not the status."""
    for _ in range(20):
        _call('POST', '/api/friends/requests', {'email': friend_email}, owner_token)
        s, d, _ = _call('GET', '/api/friends/requests', token=friend_token)
        incoming = (d or {}).get('incoming') or []
        if incoming:
            s, _, _ = _call('POST', f"/api/friends/requests/{incoming[0]['id']}/accept", None, friend_token)
            return s == 200
        time.sleep(1)
    return False


def pay_share(token, order_id, share_id):
    s, d, _ = _call('POST', f'/api/orders/{order_id}/split/shares/{share_id}/payment-intent', {}, token)
    if s != 201 or not d:
        return False
    s, d, _ = _call('POST', f"/api/payments/intents/{d['intentId']}/confirm", {'paymentToken': 'TEST_OK'}, token)
    return s == 200


def split_and_pay(owner_token, friend_token, friend_id, order_id, pay_friend=True):
    """Split the order between owner and friend, both accept, both pay. Returns (ok, split view)."""
    s, split, raw = _call('POST', f'/api/orders/{order_id}/split', {'participantIds': [friend_id]}, owner_token)
    if s != 201 or not split:
        return False, raw
    shares = split.get('shares') or []
    mine = split.get('myShareId')
    theirs = next((x['shareId'] for x in shares if x.get('participantId') == friend_id), None)
    _call('POST', f'/api/orders/{order_id}/split/shares/{theirs}/accept', None, friend_token)
    ok = pay_share(owner_token, order_id, mine)
    if pay_friend:
        ok = pay_share(friend_token, order_id, theirs) and ok
    s, view, _ = _call('GET', f'/api/orders/{order_id}/split', token=owner_token)
    return ok, view
