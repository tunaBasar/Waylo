"""Test helper: make the hotel documents of an organization APPROVED so a publication request is accepted.

PARTNER-ONBOARDING-CONTRACT 1.5/3: HotelPublicationService answers 409 DOCUMENTS_MISSING until the organization's
TAX_CERTIFICATE and the hotel's TOURISM_CERTIFICATE are APPROVED. Test fixtures call ensure_hotel_documents() right
before POST /api/hotels/{id}/publication-requests. Standard library only; document numbers are visibly test data.

Usage (acceptance/ scripts need the parent directory on sys.path first):
    sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))   # scripts/
    import hotel_documents
    hotel_documents.ensure_hotel_documents(BASE, hotel_documents.bearer(owner_token),
                                           hotel_documents.bearer(admin_token), org_id, hotel_id)
"""
import atexit
import json
import os
import secrets
import sys
import urllib.error
import urllib.request

import demo_tax
import sample_pdf

PDF = sample_pdf.make_pdf(('Waylo', 'ÖRNEK BELGE', 'Demo otel belgesi'))  # a real page, the preview shows it


def bearer(token):
    return {'Authorization': 'Bearer ' + token}


def _request(method, url, headers, body=None, content_type=None):
    h = dict(headers)
    if content_type:
        h['Content-Type'] = content_type
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=body, method=method, headers=h), timeout=30) as r:
            raw = r.read()
            status = r.status
    except urllib.error.HTTPError as e:
        raw = e.read()
        status = e.code
    try:
        parsed = json.loads(raw) if raw else {}
    except ValueError:
        parsed = {}
    return status, parsed


def _unwrap(parsed):
    if isinstance(parsed, dict) and 'data' in parsed:
        return parsed['data']
    return parsed


def _multipart(fields, file_bytes):
    boundary = '----hoteldoc' + secrets.token_hex(8)
    parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
             for k, v in fields.items() if v]
    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="belge.pdf"\r\n'
                 f'Content-Type: application/pdf\r\n\r\n'.encode() + file_bytes + b'\r\n')
    parts.append(f'--{boundary}--\r\n'.encode())
    return b''.join(parts), 'multipart/form-data; boundary=' + boundary


def _upload(base, owner_headers, org_id, doc_type, number, hotel_id=None):
    body, ctype = _multipart({'type': doc_type, 'documentNumber': number, 'hotelId': hotel_id}, PDF)
    status, parsed = _request('POST', f'{base}/api/partner/organizations/{org_id}/hotel-documents',
                              owner_headers, body, ctype)
    if status != 201:
        raise RuntimeError(f'hotel document upload {doc_type} -> {status}')
    return _unwrap(parsed)['id']


def organization_of_hotel(base, owner_headers, hotel_id):
    """The organization id of a hotel the owner can read (for callers that only know the hotel)."""
    status, parsed = _request('GET', f'{base}/api/hotels/{hotel_id}', owner_headers)
    org = (_unwrap(parsed) or {}).get('organizationId') if status == 200 else None
    if not org:
        raise RuntimeError(f'cannot resolve the organization of hotel {hotel_id} (GET -> {status})')
    return org


_ON_SALE = []  # (base, admin headers, hotel id) of every hotel a test script made publishable


def take_off_sale(base, admin_headers, hotel_id):
    """Archive a test hotel through the admin API (nothing is deleted): it leaves search and the city box."""
    status = None
    for decision in ('SUSPEND', 'ARCHIVE'):  # a published hotel is suspended first (PublicationStateMachine)
        status, _ = _request('POST', f'{base}/api/admin/hotels/{hotel_id}/publication-status', admin_headers,
                             json.dumps({'decision': decision, 'reason': 'Test oteli, test bitti'}).encode(), 'application/json')
    return status


def _off_sale_at_exit():
    # every test-*.py run: at the normal end, on an exception and on sys.exit, also when it failed half way
    while _ON_SALE:
        base, admin_headers, hotel_id = _ON_SALE.pop()
        try:
            take_off_sale(base, admin_headers, hotel_id)
        except Exception as e:  # noqa: BLE001
            print(f'test hotel {hotel_id} could not be taken off sale: {e}')


atexit.register(_off_sale_at_exit)


def _is_test_run():
    # seeds and the UI fixture publish hotels that must stay; WAYLO_KEEP_TEST_HOTELS=1 keeps them for a manual look
    return os.path.basename(sys.argv[0] or '').startswith('test-') and os.environ.get('WAYLO_KEEP_TEST_HOTELS') != '1'


def ensure_hotel_documents(base, owner_headers, admin_headers, org_id, hotel_id):
    """Upload (when not APPROVED yet) and approve the TAX_CERTIFICATE of org_id and the TOURISM_CERTIFICATE of
    hotel_id. org_id may be None: it is then read from the hotel. Returns the ids of the documents it approved."""
    if _is_test_run() and hotel_id and all(h[2] != hotel_id for h in _ON_SALE):
        _ON_SALE.append((base, admin_headers, hotel_id))
    if not org_id:
        org_id = organization_of_hotel(base, owner_headers, hotel_id)
    status, parsed = _request('GET', f'{base}/api/partner/organizations/{org_id}/hotel-documents/status', owner_headers)
    if status != 200:
        raise RuntimeError(f'hotel document status -> {status}')
    requirements = (_unwrap(parsed) or {}).get('requirements') or []
    tax_ok = any(r.get('type') == 'TAX_CERTIFICATE' and r.get('state') == 'APPROVED' for r in requirements)
    tourism_ok = any(r.get('type') == 'TOURISM_CERTIFICATE' and r.get('hotelId') == hotel_id
                     and r.get('state') == 'APPROVED' for r in requirements)
    uploaded = []
    if not tax_ok:
        uploaded.append(_upload(base, owner_headers, org_id, 'TAX_CERTIFICATE', demo_tax.demo_vkn('test-' + secrets.token_hex(6))))
    if not tourism_ok:
        uploaded.append(_upload(base, owner_headers, org_id, 'TOURISM_CERTIFICATE',
                                'TEST-TB-' + secrets.token_hex(3), hotel_id))
    for doc_id in uploaded:
        status, _ = _request('POST', f'{base}/api/admin/hotel-documents/{doc_id}/approve', admin_headers)
        if status not in (200, 204):
            raise RuntimeError(f'hotel document approve -> {status}')
    return uploaded
