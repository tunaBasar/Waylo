"""Checksum-valid demo tax numbers for seeds and live test scripts.

hotel, car-rental and bus services accept a TAX_CERTIFICATE only with a real tax number (VKN: 10 digits with the GİB
checksum, or an 11 digit T.C. number), error 400 INVALID_TAX_NUMBER. demo_vkn(name) is deterministic (a second seed run
gives the same number) and differs per company (staff see a warning when two companies share a number).
"""
import random
import zlib


def demo_iban(rng=random.SystemRandom()):
    """A random checksum-valid demo TR IBAN (bank code 00061, mod 97, like e2e/helpers.ts randomTrIban), never a real account.
    Live tests take a new one per run: an IBAN may belong to one company only (409 otherwise)."""
    bban = '00061' + '0' + ''.join(str(rng.randrange(10)) for _ in range(16))
    return f'TR{98 - int(bban + "292700") % 97:02d}{bban}'


def grouped(iban):
    """'TR33 0006 1005 ...' as a person types it."""
    return ' '.join(iban[i:i + 4] for i in range(0, len(iban), 4))


def vkn(seed):
    """A valid-checksum demo VKN (GİB algorithm on the 10th digit) from an integer."""
    base = f'{seed % 10 ** 9:09d}'
    s = 0
    for i, c in enumerate(base):
        t = (int(c) + 9 - i) % 10
        v = (t * 2 ** (9 - i)) % 9
        if t and not v:
            v = 9
        s += v
    return base + str((10 - s % 10) % 10)


def demo_vkn(name):
    """Deterministic valid VKN for a company name or tag. Different names give different numbers."""
    h = zlib.crc32(name.encode('utf-8')) * 2654435761 + zlib.adler32(name.encode('utf-8'))
    return vkn(h)
