"""A small valid one-page PDF for seed and test documents (hog 01.01.2027, document preview).

The old seed files had a catalog and no page, so the admin preview showed an empty frame even in a browser with a PDF
viewer. This page carries visible text (the document kind and "ÖRNEK BELGE"), so operations sees what it reviews.
Only the standard Helvetica font and WinAnsi letters: Turkish letters outside WinAnsi (ş, ğ, ı, İ) are written plain.
"""

_PLAIN = str.maketrans({'ş': 's', 'Ş': 'S', 'ğ': 'g', 'Ğ': 'G', 'ı': 'i', 'İ': 'I'})


def _text(s):
    s = s.translate(_PLAIN).replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')
    return s.encode('cp1252', 'replace')


def make_pdf(lines=('Waylo', 'ÖRNEK BELGE')):
    body = b'BT /F1 18 Tf 72 760 Td 24 TL'
    for line in lines:
        body += b' (' + _text(line) + b') Tj T*'
    body += b' ET'
    objects = [
        b'<</Type/Catalog/Pages 2 0 R>>',
        b'<</Type/Pages/Kids[3 0 R]/Count 1>>',
        b'<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>',
        b'<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>',
        b'<</Length ' + str(len(body)).encode() + b'>>stream\n' + body + b'\nendstream',
    ]
    out = b'%PDF-1.4\n'
    offsets = []
    for i, obj in enumerate(objects, 1):
        offsets.append(len(out))
        out += str(i).encode() + b' 0 obj' + obj + b'endobj\n'
    xref = len(out)
    out += b'xref\n0 ' + str(len(objects) + 1).encode() + b'\n0000000000 65535 f \n'
    for off in offsets:
        out += b'%010d 00000 n \n' % off
    out += b'trailer<</Size ' + str(len(objects) + 1).encode() + b'/Root 1 0 R>>\nstartxref\n' + str(xref).encode() + b'\n%%EOF\n'
    return out


if __name__ == '__main__':
    import sys
    sys.stdout.buffer.write(make_pdf(sys.argv[1:] or ('Waylo', 'ÖRNEK BELGE')))
