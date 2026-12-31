import { LEGAL_COMPANY, companyValue, fillCompany } from '@/features/legal/legalCompany';
import { LEGAL_ACCEPT_TEXT, LEGAL_DRAFT_NOTE, LEGAL_PAGES, legalPage, orderContractSections, sellerBoxLines } from '@/features/legal/legalTexts';

/** DECISIONS-3112 section 6 in the app: same twin as the web (frontend/test/legal-texts.test.mjs compares the files). */
describe('legal texts (app)', () => {
  it('has the nine draft pages and the draft note', () => {
    expect(LEGAL_PAGES.map((p) => p.slug)).toEqual(['gizlilik', 'kullanim-kosullari', 'on-bilgilendirme', 'mesafeli-satis', 'iptal-iade', 'cerezler', 'hakkimizda', 'iletisim', 'paket-tur']);
    expect(LEGAL_DRAFT_NOTE).toBe('Taslak metin. Avukat onayından geçmedi.');
    expect(legalPage('nope')).toBeNull();
  });

  it('keeps company data empty and shows placeholders', () => {
    expect(Object.values(LEGAL_COMPANY).every((v) => v === '')).toBe(true);
    expect(companyValue('mersis')).toBe('[MERSİS numarası eklenecek]');
    expect(fillCompany('Waylo, {unvan}')).toBe('Waylo, [Şirket unvanı eklenecek]');
  });

  it('box wording, seller box and order documents', () => {
    expect(LEGAL_ACCEPT_TEXT).toBe('Ön bilgilendirme formunu ve mesafeli satış sözleşmesini okudum, onaylıyorum.');
    expect(sellerBoxLines({ vertical: 'CAR' })[0].value).toBe('eklenecek');
    const s = JSON.stringify(orderContractSections({ orderId: 'o', createdText: 'x', totalText: '₺1,00', items: [{ vertical: 'FLIGHT', title: 'Uçuş', amountText: '₺1,00', supplier: 'DUFFEL' }] }));
    expect(s).toMatch(/m\.2\/2-h/);
    expect(s).toMatch(/Duffel Technology Ltd\./);
  });
});
