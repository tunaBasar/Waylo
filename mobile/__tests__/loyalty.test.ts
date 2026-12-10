import { applyPoints, balanceText, entryText, historyRows, loyaltyErrorMessage, maxUsablePoints, orderLoyaltyLines, type LoyaltyEntry } from '@/features/loyalty/rules';

const e = (type: LoyaltyEntry['type'], points: number, note: string | null = null): LoyaltyEntry =>
  ({ id: 'x', type, points, orderId: 'o', orderItemId: null, note, createdAt: '2026-12-08T10:00:00Z' });
const entry = (id: string, type: LoyaltyEntry['type'], points: number, orderId: string | null, createdAt: string, note: string | null = null): LoyaltyEntry =>
  ({ id, type, points, orderId, orderItemId: null, note, createdAt });

describe('loyalty rules (LOYALTY-CONTRACT 3.1, 5)', () => {
  it('profile balance in points and TL', () => {
    expect(balanceText(1250)).toBe('1.250 puan = 12,50 TL');
  });

  it('checkout toggle is off by default and keeps the 50 % cap and 100-point steps', () => {
    expect(applyPoints(1250, 1000, 'TRY', false)).toEqual({ points: 0, discount: 0, newTotal: 1000 });
    expect(applyPoints(1250, 1000, 'TRY', true)).toEqual({ points: 1200, discount: 12, newTotal: 988 });
    expect(maxUsablePoints(100000, 10, 'TRY')).toBe(500);
    expect(maxUsablePoints(1000, 1000, 'EUR')).toBe(0);
  });

  it('history rows and order lines', () => {
    expect(entryText(e('EARN', 980))).toEqual({ text: 'Kullanılan hizmetten kazanılan puan', delta: '+980' });
    expect(entryText(e('RETURN', 300)).text).toContain('geri yüklendi');
    expect(orderLoyaltyLines([e('HOLD', -1250), e('EARN', 980)])).toEqual(['Bu siparişte 1.250 puan kullanıldı', 'Bu siparişten 980 puan kazandınız']);
    expect(orderLoyaltyLines([e('HOLD', -1000), e('RELEASE', 1000)])).toEqual([]);
  });

  it('a paid order is one history row: the HOLD points with the COMMIT date', () => {
    const rows = historyRows([
      entry('c', 'COMMIT', 0, 'o1', '2026-12-08T12:00:00Z', '5000 puan harcandı'),
      entry('h', 'HOLD', -5000, 'o1', '2026-12-08T11:00:00Z'),
      entry('a', 'ADJUST', 500, null, '2026-12-01T10:00:00Z', 'Telafi'),
    ]);
    expect(rows).toEqual([
      { id: 'c', createdAt: '2026-12-08T12:00:00Z', text: 'Siparişte kullanıldı', delta: '-5.000' },
      { id: 'a', createdAt: '2026-12-01T10:00:00Z', text: 'Düzeltme: Telafi', delta: '+500' },
    ]);
  });

  it('a HOLD alone stays set aside, HOLD + RELEASE stay two rows, other types are unchanged', () => {
    expect(historyRows([entry('h', 'HOLD', -1200, 'o2', '2026-12-08T11:00:00Z')]))
      .toEqual([{ id: 'h', createdAt: '2026-12-08T11:00:00Z', text: 'Siparişte kullanılmak üzere ayrıldı', delta: '-1.200' }]);
    const two = historyRows([entry('r', 'RELEASE', 1000, 'o3', '2026-12-08T13:00:00Z'), entry('h', 'HOLD', -1000, 'o3', '2026-12-08T12:00:00Z')]);
    expect(two.map((r) => [r.text, r.delta])).toEqual([['Sipariş tamamlanmadı, puan geri yüklendi', '+1.000'], ['Siparişte kullanılmak üzere ayrıldı', '-1.000']]);
    const other = historyRows([entry('e', 'EARN', 980, 'o4', '2026-12-09T10:00:00Z'), entry('t', 'RETURN', 300, 'o5', '2026-12-09T09:00:00Z')]);
    expect(other.map((r) => r.delta)).toEqual(['+980', '+300']);
  });

  it('holds and commits only pair inside the same order and never use the note number', () => {
    const rows = historyRows([
      entry('c2', 'COMMIT', 0, 'oB', '2026-12-08T15:00:00Z', '9999 puan harcandı'),
      entry('h1', 'HOLD', -300, 'oA', '2026-12-08T14:00:00Z'),
      entry('h2', 'HOLD', -700, 'oB', '2026-12-08T13:00:00Z'),
    ]);
    expect(rows.map((r) => [r.id, r.text, r.delta])).toEqual([
      ['c2', 'Siparişte kullanıldı', '-700'],
      ['h1', 'Siparişte kullanılmak üzere ayrıldı', '-300'],
    ]);
    expect(historyRows([entry('c', 'COMMIT', 0, 'oZ', '2026-12-08T15:00:00Z', '5000 puan harcandı')]).map((r) => r.delta)).toEqual(['']);
    // the server sends the spent points on the COMMIT row itself
    expect(historyRows([entry('c', 'COMMIT', -5000, 'oZ', '2026-12-08T15:00:00Z', '5000 puan harcandı')]).map((r) => [r.text, r.delta])).toEqual([['Siparişte kullanıldı', '-5.000']]);
    expect(historyRows([entry('c', 'COMMIT', -5000, 'o1', '2026-12-08T12:00:00Z'), entry('h', 'HOLD', -5000, 'o1', '2026-12-08T11:00:00Z')]).map((r) => [r.id, r.delta])).toEqual([['c', '-5.000']]);
  });

  it('a refused point use shows a formal message, other codes keep the server text', () => {
    expect(loyaltyErrorMessage('LOYALTY_CAP', 'Puanla siparişin en fazla yarısı ödenebilir.')).toMatch(/en fazla yarısı ödenebilir.*kuponu.*Puan kullanımını kapatıp/);
    expect(loyaltyErrorMessage('LOYALTY_INSUFFICIENT')).toMatch(/bakiyeniz/);
    expect(loyaltyErrorMessage('LOYALTY_HOLD_CONFLICT', 'Sunucu metni')).toBe('Sunucu metni');
    expect(loyaltyErrorMessage('LOYALTY_X', '')).toMatch(/yeniden deneyin/);
  });
});
