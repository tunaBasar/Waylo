"""Random plates for live test fixtures. '34 TST' + 3 digits had only 900 values and collided with leftovers
(23505 vehicles_plate_number_key / buses). Three letters (valid plate letters: no Q, W, X) and three digits give
23^3 * 900 = about 11 million values per city code."""
import secrets

PLATE_LETTERS = 'ABCDEFGHIJKLMNOPRSTUVYZ'


def random_plate(city='34'):
    """'34 KRT 482': city code, three letters, three digits."""
    letters = ''.join(secrets.choice(PLATE_LETTERS) for _ in range(3))
    return f'{city} {letters} {secrets.randbelow(900) + 100}'
