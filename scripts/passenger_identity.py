"""Valid generated passenger identities for live scripts (PASSENGER-IDENTITY-CONTRACT.md section 4).

Never real people: a random 8-digit base plus a per-process counter, run through the official TCKN checksum, so every
call returns a distinct valid T.C. kimlik numarası.
"""
import itertools
import random

_counter = itertools.count(random.randint(0, 10**8 - 1))


def tckn(seed):
    """Valid TCKN (official checksum algorithm) derived from a number, unique per seed (same as test-bus.py)."""
    d = [1] + [int(c) for c in str(seed % 10**8).zfill(8)]
    d.append(((sum(d[0:9:2]) * 7) - sum(d[1:9:2])) % 10)
    d.append(sum(d) % 10)
    return ''.join(str(x) for x in d)


def flight_identity():
    """identityType/identityNumber fields for one flight passenger, distinct per call."""
    return {'identityType': 'TCKN', 'identityNumber': tckn(next(_counter))}
