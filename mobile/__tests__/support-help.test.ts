import { filterFaq, FAQ_GROUPS, foldTr } from '@/features/help/faq';
import { expectedReplyText, isDelayed, OUT_OF_HOURS_NOTE } from '@/features/support/hours';

// Istanbul is UTC+3. 2026-12-08 is a Tuesday, 2026-12-11 a Friday, 2026-12-12 a Saturday. Public holidays are not modelled.
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+03:00`);

describe('support hours', () => {
  it('expected reply text: weekday morning, evening, Friday evening, weekend', () => {
    expect(expectedReplyText(at('2026-12-08', '10:30'), '42')).toBe("Talebiniz alındı (#42). Beklenen yanıt: bugün 18.00'e kadar.");
    expect(expectedReplyText(at('2026-12-08', '19:00'), '42')).toBe(`Talebiniz alındı (#42). Beklenen yanıt: yarın. ${OUT_OF_HOURS_NOTE}`);
    expect(expectedReplyText(at('2026-12-11', '19:00'), '42')).toBe(`Talebiniz alındı (#42). Beklenen yanıt: pazartesi. ${OUT_OF_HOURS_NOTE}`);
    expect(expectedReplyText(at('2026-12-12', '11:00'), '42')).toBe(`Talebiniz alındı (#42). Beklenen yanıt: pazartesi. ${OUT_OF_HOURS_NOTE}`);
  });

  it('delayed badge only for OPEN cases waiting more than 24 working hours', () => {
    const created = at('2026-12-07', '09:00').toISOString();
    // 24 working hours from Monday 09.00: Mon 9 h + Tue 9 h + Wed 6 h = Wednesday 15.00 exactly ("more than", so still false)
    expect(isDelayed('OPEN', created, at('2026-12-09', '15:00'))).toBe(false);
    expect(isDelayed('OPEN', created, at('2026-12-09', '15:01'))).toBe(true);
    expect(isDelayed('ANSWERED', created, at('2026-12-20', '13:00'))).toBe(false);
  });
});

describe('faq search', () => {
  const count = (q: string) => filterFaq(FAQ_GROUPS, q).reduce((n, g) => n + g.items.length, 0);
  it('is Turkish case and i/ı aware', () => {
    expect(foldTr('İPTAL ıpek')).toBe('iptal ipek');
    expect(count('IPTAL')).toBe(count('iptal'));
    expect(count('İptal')).toBe(count('iptal'));
    expect(count('otobus')).toBe(count('otobüs'));
    expect(count('iptal')).toBeGreaterThan(0);
    expect(count('zzzqqq')).toBe(0);
  });
  it('has the bus rule and the points group', () => {
    expect(JSON.stringify(FAQ_GROUPS)).toContain('6 ay');
    const points = FAQ_GROUPS.find((g) => g.title === 'Puanlar');
    expect(points?.items.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(points)).toContain('100 puan');
    expect(filterFaq(FAQ_GROUPS, 'PUAN').some((g) => g.id === 'puanlar')).toBe(true);
  });
  const answer = (q: string) => FAQ_GROUPS.flatMap((g) => g.items).find((i) => i.q === q)?.a ?? '';
  it('states the facts of 31.12: flight cancel, check-in, split with a flight, support without an order', () => {
    const cancel = answer('Uçuşu ne zaman iptal edebilirim?');
    expect(cancel).not.toContain('24 saat öncesine kadar ücretsiz');
    expect(cancel).toContain('iptal koşulu teklifte ve siparişte yazar');
    expect(cancel).toContain("Waylo'nun kendi uçuşlarını kalkıştan 24 saat öncesine kadar iptal edebilirsiniz.");
    expect(cancel).toContain('havayolunun ücret kurallarına göre');
    expect(cancel).toContain('Hizmet bedeli sizin iptalinizde iade edilmez');
    const checkin = answer('Uçuş için online check-in ne zaman açılır?');
    expect(checkin).toContain('kendi uçuşlarında');
    expect(checkin).toContain('havayolunun sitesinden');
    expect(answer('Arkadaşlarımla ödemeyi nasıl bölüşürüm?')).toContain('24 saat tutmadığı bir uçuş içeren sipariş bölüştürülemez');
    expect(answer('Destek talebini nasıl açarım?')).toContain('sipariş vermeden önce de talep açabilirsiniz');
    expect(JSON.stringify(FAQ_GROUPS)).not.toMatch(/Duffel|INTERNAL|\u2013|\u2014/);
  });
});
