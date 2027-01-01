import {
  QUICK_CHOICES, appendSentence, choiceSentence, cleanDraft, guestNameProblem, otherGuestSlots, specialRequestsDocHtml,
  specialTargets, specialTextProblem,
} from '@/features/specialRequests/specialRequests';

// D129 SPECIAL-REQUESTS-CONTRACT: same behaviour as the web twin (frontend/test/special-requests.test.mjs).
describe('special requests helpers', () => {
  it('has the quick choices and the late hour', () => {
    expect(QUICK_CHOICES.HOTEL.map((c) => c.key)).toEqual(['baby-cot', 'late', 'adjacent', 'quiet', 'wheelchair', 'guide-dog', 'pet']);
    expect(QUICK_CHOICES.BUS.map((c) => c.key)).toEqual(['front', 'boarding-help', 'guide-dog', 'wheelchair', 'pet']);
    expect(QUICK_CHOICES.TOUR.map((c) => c.key)).toEqual(['vegetarian', 'walking', 'wheelchair', 'guide-dog']);
    expect(choiceSentence(QUICK_CHOICES.HOTEL[1], '23:00')).toBe('Geç giriş yapacağız, tahmini saat 23:00.');
  });

  it('appends once and never over the limit', () => {
    const a = appendSentence('', 'Rehber köpekle geliyorum.');
    expect(appendSentence(a, 'Rehber köpekle geliyorum.')).toBe(a);
    expect(appendSentence('x'.repeat(495), 'Rehber köpekle geliyorum.')).toBe('x'.repeat(495));
  });

  it('mirrors the server text rules', () => {
    expect(specialTextProblem('Saat 23.30 gibi geliriz')).toBeNull();
    expect(specialTextProblem('<i>')).toMatch(/< ve >/);
    expect(specialTextProblem('ornek.com')).toMatch(/bağlantı/);
    expect(guestNameProblem('Ayşe Yılmaz')).toBeNull();
    expect(guestNameProblem('A1')).not.toBeNull();
  });

  it('counts further guests, cleans drafts and zips targets', () => {
    expect(otherGuestSlots(2, 1)).toBe(2);
    expect(cleanDraft({ text: ' ', guestNames: [[' ']] })).toBeNull();
    const targets = specialTargets(
      [{ vertical: 'FLIGHT' }, { vertical: 'CAR', special: { text: 'Bebek koltuğu rica ediyoruz.' } }],
      [{ id: 'f', vertical: 'FLIGHT' }, { id: 'c', vertical: 'CAR' }],
    );
    expect(targets).toEqual([{ itemId: 'c', draft: { text: 'Bebek koltuğu rica ediyoruz.' } }]);
  });

  it('escapes the document section', () => {
    const html = specialRequestsDocHtml([{ orderItemId: 'c', orderId: 'o', vertical: 'CAR', text: '<x>', guestNames: null,
      status: 'OPEN', answerNote: null, answeredAt: null }], [{ id: 'c', vertical: 'CAR', description: 'Araç' }]);
    expect(html).toContain('&lt;x&gt;');
    expect(html).toContain('Firmanın yanıtı bekleniyor');
  });
});
