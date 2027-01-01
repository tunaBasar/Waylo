import { weightedShares, sharePreview, splitBlockedText, deadlineText, isConsentCode, isEmail, shareStatusText, splitStatusText, declinedShares, splitErrorMessage, payTimeLeft, expiredSplitReason, splitRefundRows } from '@/features/split/rules';

test('split reasons come from details and fall back to the code text', () => {
  const mk = (reason?: string) => ({ status: 422, code: 'ORDER_NOT_SPLITTABLE', message: 'x', details: reason ? { reason } : null });
  expect(splitErrorMessage(mk('HOLD_EXPIRED'))).toBe('Bu siparişin ayırma süresi doldu. Sepetten yeniden sipariş oluşturun.');
  expect(splitErrorMessage(mk('NOT_AWAITING_PAYMENT'))).toBe('Ödenmiş ya da iptal edilmiş sipariş bölüşülemez.');
  expect(splitErrorMessage(mk('PAYMENT_STARTED'))).toBe('Ödemesi başlamış sipariş bölüşülemez.');
  expect(splitErrorMessage(mk('WINDOW_PASSED'))).toBe('Bölüşme süresi geçti.');
  expect(splitErrorMessage(mk('UNKNOWN'))).toContain('bölüşülemez');
  expect(splitErrorMessage(mk())).toContain('bölüşülemez');
});

test('time left to pay and expiry reason', () => {
  const t0 = Date.parse('2026-12-03T10:00:00Z');
  expect(payTimeLeft('PENDING', '2026-12-03T10:12:00Z', t0)).toBe('Ödeme için 12 dk');
  expect(payTimeLeft('PENDING', '2026-12-03T10:00:10Z', t0)).toBe('Ödeme için 1 dk');
  expect(payTimeLeft('PENDING', '2026-12-03T11:05:00Z', t0)).toBe('Ödeme için 1 sa 5 dk');
  expect(payTimeLeft('PENDING', '2026-12-03T09:59:00Z', t0)).toBeNull();
  expect(payTimeLeft('CONFIRMED', '2026-12-03T10:12:00Z', t0)).toBeNull();
  expect(payTimeLeft('PENDING', null, t0)).toBeNull();
  expect(expiredSplitReason('PENDING', '2026-12-03T09:59:00Z', t0)).toBe('Bu siparişin ayırma süresi doldu. Sepetten yeniden sipariş oluşturun.');
  expect(expiredSplitReason('EXPIRED', null, t0)).not.toBeNull();
  expect(expiredSplitReason('PENDING', '2026-12-03T10:12:00Z', t0)).toBeNull();
  expect(expiredSplitReason('CONFIRMED', '2026-12-03T09:00:00Z', t0)).toBeNull();
});

const now = Date.parse('2026-11-29T10:00:00Z');
test('equal shares round down to kuruş, remainder to owner', () => {
  expect(sharePreview(100, 2)).toEqual({ owner: 33.34, each: 33.33, people: 3 });
  expect(sharePreview(100, 1)).toEqual({ owner: 50, each: 50, people: 2 });
  expect(sharePreview(0.1, 2)).toEqual({ owner: 0.04, each: 0.03, people: 3 });
});
test('shares always add up to the total', () => {
  for (const [t, n] of [[1234.56, 7], [999.99, 9], [10, 3]] as const) {
    const p = sharePreview(t, n);
    expect(p).not.toBeNull();
    if (p) expect(Math.round((p.owner + p.each * n) * 100)).toBe(Math.round(t * 100));
  }
});
test('preview rejects bad input', () => {
  expect(sharePreview(100, 0)).toBeNull();
  expect(sharePreview(100, 10)).toBeNull();
  expect(sharePreview(0, 2)).toBeNull();
});
test('deadline countdown text', () => {
  expect(deadlineText('2026-11-30T09:59:00Z', now)).toBe('23 sa 59 dk');
  expect(deadlineText('2026-11-29T10:12:30Z', now)).toBe('12 dk 30 sn');
  expect(deadlineText('2026-11-29T10:00:45Z', now)).toBe('45 sn');
  expect(deadlineText('2026-11-29T09:00:00Z', now)).toBeNull();
  expect(deadlineText(null, now)).toBeNull();
  expect(deadlineText('x', now)).toBeNull();
});
test('code and e-mail validation', () => {
  expect(isConsentCode('123456')).toBe(true);
  expect(isConsentCode('12345')).toBe(false);
  expect(isConsentCode('12345a')).toBe(false);
  expect(isEmail('a@b.co')).toBe(true);
  expect(isEmail('a@b')).toBe(false);
});
test('labels and invitation share shapes', () => {
  expect(shareStatusText('PAID')).toBe('Ödendi');
  expect(shareStatusText('X')).toBe('X');
  expect(splitStatusText('COMPLETED')).toBe('Herkes ödedi');
  expect(declinedShares({ orderId: 'o', status: 'OPEN', ownerId: 'u', ownerDisplayName: 'A', deadlineAt: 'x', myShareId: null, currency: 'TRY', totalAmount: 2, shares: [{ shareId: '1', participantId: 'p1', displayName: 'a', amount: 1, currency: 'TRY', status: 'DECLINED', paidByDisplayName: null, paidAt: null }, { shareId: '2', participantId: 'p2', displayName: 'b', amount: 1, currency: 'TRY', status: 'PAID', paidByDisplayName: 'b', paidAt: 'x' }] })).toHaveLength(1);
});

test('every backend error code has a Turkish message', () => {
  const codes = ['SPLIT_NOT_FRIENDS', 'SPLIT_HOLD_UNAVAILABLE', 'CONSENT_CODE_INVALID', 'SPLIT_EXISTS', 'SPLIT_NOT_OPEN', 'SHARE_STATE_INVALID',
    'SHARE_ALREADY_PAID', 'SPLIT_PARTICIPANTS_INVALID', 'ORDER_NOT_SPLITTABLE', 'CONSENT_CODE_REQUIRED', 'CONSENT_NOT_NEEDED', 'FRIENDS_UNAVAILABLE'];
  for (const code of codes) expect(splitErrorMessage({ status: 409, code, message: 'english' })).not.toBe('english');
  expect(splitErrorMessage({ status: 500, code: 'X', message: 'boom' })).toBe('boom');
});

test('rate limit and split error texts', () => {
  expect(splitErrorMessage({ code: 'FRIEND_REQUEST_LIMIT' })).toBe('Bugün çok fazla arkadaşlık isteği gönderdiniz. Yarın tekrar deneyin.');
  expect(splitErrorMessage({ code: 'CONSENT_REQUEST_LIMIT' })).toBe('Çok fazla onay kodu istendi. Bir saat sonra tekrar deneyin.');
  expect(splitErrorMessage({ code: 'ORDER_IS_SPLIT' })).toBe('Bu sipariş bölüştürüldü, herkes kendi payını öder.');
});

test('a DUFFEL flight in the order shows the reason instead of the split button', () => {
  const text = 'Havayolu bu uçuşun fiyatını kısa süre tuttuğu için hesap bölüştürülemez.';
  expect(splitBlockedText([{ vertical: 'HOTEL' }, { vertical: 'FLIGHT', flight: { supplier: 'DUFFEL' } }])).toBe(text);
  expect(splitBlockedText([{ vertical: 'FLIGHT', flight: { supplier: 'WAYLO' } }, { vertical: 'BUS' }])).toBeNull();
  expect(splitBlockedText(undefined)).toBeNull();
});

test('B4: paid shares go back in full to whoever paid them', () => {
  expect(splitRefundRows([
    { status: 'PAID', amount: 400, currency: 'TRY', displayName: 'Can D.', paidByDisplayName: 'Ece K.' },
    { status: 'INVITED', amount: 400, currency: 'TRY', displayName: 'Ali V.', paidByDisplayName: null },
  ])).toEqual([{ name: 'Ece K.', amount: 400, currency: 'TRY' }]);
});

test('D145 weightedShares: same kuruş as the backend, all 1 is the equal split, sum over 10 is refused', () => {
  expect(weightedShares(100, [1, 3, 1])).toEqual([20, 60, 20]);
  expect(weightedShares(100, [1, 2])).toEqual([33.34, 66.66]);
  const eq = sharePreview(100, 2)!;
  expect(weightedShares(100, [1, 1, 1])).toEqual([eq.owner, eq.each, eq.each]);
  expect(weightedShares(100, [5, 6])).toBeNull();
  expect(weightedShares(100, [1, 10])).toBeNull();
});
