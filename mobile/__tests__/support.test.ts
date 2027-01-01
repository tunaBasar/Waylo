import { BODY_MAX, canClose, canReply, capabilitiesText, caseOrigin, hasNewAnswer, resolvedLabel, ROLE_LABEL, STATUS_LABEL, SUBJECT_MAX, supportErrorMessage, TOPIC_LABEL, TOPIC_ORDER, validateMessage, validateNewCase, validateNewTopicCase } from '../src/features/support/api';

describe('support helpers', () => {
  it('labels', () => {
    expect(STATUS_LABEL).toEqual({ OPEN: 'Açık', ANSWERED: 'Yanıtlandı', CLOSED: 'Kapalı' });
    expect(ROLE_LABEL).toEqual({ CUSTOMER: 'Müşteri', PARTNER: 'İşletme', ADMIN: 'Waylo' });
  });
  it('canReply / canClose', () => {
    expect(canReply('OPEN', 'CUSTOMER')).toBe(true);
    expect(canReply('ANSWERED', 'PARTNER')).toBe(true);
    expect(canReply('CLOSED', 'ADMIN')).toBe(false);
    expect(canClose('OPEN', 'CUSTOMER')).toBe(true);
    expect(canClose('OPEN', 'PARTNER')).toBe(false);
    expect(canClose('CLOSED', 'CUSTOMER')).toBe(false);
  });
  it('validates', () => {
    expect(validateMessage('  ')).toBeTruthy();
    expect(validateMessage('a'.repeat(BODY_MAX + 1))).toBeTruthy();
    expect(validateMessage('merhaba')).toBeNull();
    expect(validateNewCase('', 'x').subject).toBeTruthy();
    expect(validateNewCase('a'.repeat(SUBJECT_MAX + 1), 'x').subject).toBeTruthy();
    expect(validateNewCase('Konu', 'Mesaj')).toEqual({ subject: null, message: null });
  });
  it('capabilitiesText is honest while pending', () => {
    const t = capabilitiesText({ liveChat: false, channels: [], hours: null, decisionPending: true });
    expect(t).toBe('Telefonla destek henüz yok. Talebinize bu sayfadan yanıt verilir.');
    expect(capabilitiesText({ liveChat: false, channels: ['E-posta'], hours: '09-18', decisionPending: false })).toMatch(/E-posta.*09-18/);
  });
  it('topic cases: origin line, labels and validation', () => {
    expect(caseOrigin({ orderId: null, topic: 'ACCESSIBILITY' })).toBe('Erişilebilirlik ve özel ihtiyaç');
    expect(caseOrigin({ orderId: null })).toBe('Genel talep');
    expect(caseOrigin({ orderId: 'abcdef1234', topic: null })).toBe('Sipariş #abcdef12');
    expect(TOPIC_ORDER.map((t) => TOPIC_LABEL[t])).toEqual(['Genel soru', 'Satın almadan önce bir soru', 'Erişilebilirlik ve özel ihtiyaç', 'Kişisel verilerim (KVKK)', 'İşletme başvurusu ve panel']);
    expect(caseOrigin({ orderId: 'abcdef1234', topic: 'DATE_CHANGE' })).toBe('Sipariş #abcdef12 · Tarih değişikliği');
    expect(validateNewTopicCase(null, 'Konu', 'Mesaj').topic).toBe('Bir konu seçin.');
    expect(validateNewTopicCase('GENERAL', ' ', 'Mesaj').subject).toBe('Başlık boş olamaz.');
    expect(validateNewTopicCase('GENERAL', 'Konu', 'Mesaj')).toEqual({ topic: null, subject: null, message: null });
  });
  it('supportErrorMessage', () => {
    expect(supportErrorMessage({ status: 422, code: 'CASE_CLOSED' })).toMatch(/kapatılmış/);
    expect(supportErrorMessage({ status: 404 })).toMatch(/bulunamadı/);
    expect(supportErrorMessage({ status: 0 })).toMatch(/bağlanılamıyor/);
    expect(supportErrorMessage({ status: 500, message: 'boom' })).toBe('boom');
    expect(supportErrorMessage({ status: 500 })).toBe('İşlem başarısız.');
  });
  it('A2 new answer mark and A3 close label (same rules as the web)', () => {
    const c = { id: 'a', status: 'ANSWERED' as const, updatedAt: '2027-01-01T10:00:00Z' };
    expect(hasNewAnswer(c, {})).toBe(true);
    expect(hasNewAnswer(c, { a: '2027-01-01T10:05:00Z' })).toBe(false);
    expect(hasNewAnswer({ ...c, status: 'OPEN' }, {})).toBe(false);
    expect(resolvedLabel()).toBe('Sorunum çözüldü');
  });
});
