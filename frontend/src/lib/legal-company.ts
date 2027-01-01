/**
 * Company details of the legal texts (LEGAL-DRAFTS-CONTRACT section 2, DECISIONS-3112 6.1). The only place they live.
 * Import-free twins: frontend/src/lib/legal-company.ts and mobile/src/features/legal/legalCompany.ts, keep both identical. Every value stays empty until the company
 * gives the real one; an empty value is shown as "[Şirket unvanı eklenecek]" and so on. Never put a sample or a 0000 number here,
 * a test fails on it.
 */

export type CompanyKey = 'unvan' | 'adres' | 'mersis' | 'vergiDairesi' | 'vergiNo' | 'telefon' | 'eposta' | 'kep' | 'acenteBelgeNo' | 'etbis' | 'barindirma';

export const LEGAL_COMPANY: Record<CompanyKey, string> = {
  unvan: '',
  adres: '',
  mersis: '',
  vergiDairesi: '',
  vergiNo: '',
  telefon: '',
  eposta: '',
  kep: '',
  acenteBelgeNo: '',
  etbis: '',
  barindirma: '',
};

export const COMPANY_LABELS: Record<CompanyKey, string> = {
  unvan: 'Şirket unvanı',
  adres: 'Şirket adresi',
  mersis: 'MERSİS numarası',
  vergiDairesi: 'Vergi dairesi',
  vergiNo: 'Vergi numarası',
  telefon: 'Telefon numarası',
  eposta: 'E-posta adresi',
  kep: 'KEP adresi',
  acenteBelgeNo: 'Seyahat acentası belge numarası',
  etbis: 'ETBİS kayıt numarası',
  barindirma: 'Barındırma hizmeti sağlayıcısı',
};

type CompanyT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trCompany: CompanyT = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** The value, or "[Şirket unvanı eklenecek]" while it is empty (the binding legal texts keep the Turkish default). */
export function companyValue(key: CompanyKey, company: Record<CompanyKey, string> = LEGAL_COMPANY, t: CompanyT = trCompany): string {
  const v = (company[key] ?? '').trim();
  return v || t('[{label} eklenecek]', { label: t(COMPANY_LABELS[key]) });
}

/** "{unvan}" style tokens in a text become the company values (or their placeholders). */
export function fillCompany(text: string, company: Record<CompanyKey, string> = LEGAL_COMPANY, t: CompanyT = trCompany): string {
  return text.replace(/\{(\w+)\}/g, (all, k: string) => (k in COMPANY_LABELS ? companyValue(k as CompanyKey, company, t) : all));
}

/** True when the company gave this value (the drafts show a placeholder until then). */
export function companyKnown(key: CompanyKey, company: Record<CompanyKey, string> = LEGAL_COMPANY): boolean {
  return (company[key] ?? '').trim() !== '';
}

/**
 * Outside the legal drafts (footer, seller box, mails): a missing company value is left out with its separator instead of
 * showing "[... eklenecek]" ("Waylo, {unvan}" -> "Waylo"); null when nothing is left.
 */
export function fillCompanyKnown(text: string, company: Record<CompanyKey, string> = LEGAL_COMPANY): string | null {
  const out = text.replace(/(,\s*|\s*·\s*)?\{(\w+)\}/g, (all, sep: string | undefined, k: string) => {
    if (!(k in COMPANY_LABELS)) return all;
    const v = (company[k as CompanyKey] ?? '').trim();
    return v ? `${sep ?? ''}${v}` : '';
  }).trim();
  return out || null;
}
