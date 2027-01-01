'use client';

// TRIP-BUDGET-CONTRACT (D141) section 3: exact dates, the party of the Tatil tab, origin and a total budget, then the
// honest list; a line opens the existing plan with hotel, dates, party and transport filled.
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { DateField } from '@/components/calendar/DateField';
import { PlaceTypeahead } from '@/components/PlaceTypeahead';
import { fetchCityOptions, resolvePlace, type PlaceOption } from '@/lib/places';
import { savePlan } from '@/lib/plan';
import { todayIso } from '@/lib/hotel-stay';
import { useT } from '@/lib/i18n-context';
import { ideaLines, missingText, planFromIdea, tripIdeasError, tripIdeasQuery, tripPlanPath, type TripIdea, type TripIdeasAnswer, type TripIdeasInput } from '@/lib/trip-ideas';

const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
const field = 'w-full min-h-11 rounded-xl border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40';
const label = 'mb-1 block text-xs font-medium text-on-surface-variant';

export function TripIdeasPanel({ adults, childAges, infantAges }: { adults: number; childAges: number[]; infantAges: number[] }) {
  const { t, locale } = useT();
  const router = useRouter();
  const [origin, setOrigin] = useState('');
  const [originSel, setOriginSel] = useState<PlaceOption | null>(null);
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [budget, setBudget] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<TripIdeasAnswer | null>(null);
  const [asked, setAsked] = useState<TripIdeasInput | null>(null);
  const lang = locale.startsWith('tr') ? 'tr' : 'en';

  async function ask(e: FormEvent) {
    e.preventDefault();
    const pick = origin.trim() ? await resolvePlace(origin, originSel, fetchCityOptions) : null;
    const input: TripIdeasInput = { origin: pick?.value ?? '', checkIn, checkOut, adults, childAges, infantAges,
      budget: budget.trim() ? Number(budget.replace(/\D/g, '')) || null : null };
    const bad = tripIdeasError(input, todayIso());
    if (bad) { setError(t(bad)); return; }
    setError(null); setBusy(true);
    try {
      const res = await api.get<TripIdeasAnswer>(`/api/trip-ideas?${tripIdeasQuery(input)}`);
      setAnswer(res.data); setAsked(input);
    } catch {
      setAnswer(null); setError(t('Oteller şu an alınamadı, lütfen tekrar deneyin.'));
    } finally { setBusy(false); }
  }

  function open(i: TripIdea) {
    if (!asked) return;
    savePlan(planFromIdea(i, asked));
    router.push(tripPlanPath(i));
  }

  return (
    <section aria-labelledby="trip-ideas-title" className="mt-6 border-t border-outline-variant pt-4">
      <h3 id="trip-ideas-title" className="text-base font-semibold text-on-surface">{t('Tarihim ve bütçem belli, nereye gidebilirim?')}</h3>
      <form onSubmit={ask} className="mt-3 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <PlaceTypeahead label={t('Nereden yola çıkıyorsunuz?')} text={origin} onTextChange={setOrigin} onSelect={setOriginSel} fetchOptions={fetchCityOptions}
            placeholder={t('Şehir yazın ve listeden seçin')} labelClassName={label} inputClassName={field} />
        </div>
        <DateField kind="travel" label={t('Giriş')} value={checkIn} onChange={setCheckIn} />
        <DateField kind="travel" label={t('Çıkış')} value={checkOut} onChange={setCheckOut} min={checkIn || undefined} />
        <label className="sm:col-span-2"><span className={label}>{t('Toplam bütçe (TL, herkes için, vergiler dahil)')}</span>
          <input inputMode="numeric" className={field} value={budget} onChange={e => setBudget(e.target.value)} placeholder="6000" />
        </label>
        {error && <p role="alert" className="text-sm text-error sm:col-span-2">{error}</p>}
        <div className="flex sm:col-span-2 sm:justify-end">
          <button disabled={busy} className={cn('flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-5 text-sm font-semibold text-on-primary sm:w-auto', ring)}>
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">explore</span>
            {busy ? t('Aranıyor…') : t('Nereye gidebilirim?')}
          </button>
        </div>
      </form>

      {answer && (
        <div className="mt-4 space-y-2" aria-live="polite">
          {missingText(answer.missing, t).map(m => <p key={m} className="text-sm text-on-surface-variant">{m}</p>)}
          {answer.items.length === 0 && <p className="text-sm text-on-surface-variant">{t('Bu tarihlerde boş odası olan otel bulunamadı.')}</p>}
          <ul className="space-y-2">
            {answer.items.map(i => {
              const l = ideaLines(i, t, lang);
              return (
                <li key={i.city}>
                  <button type="button" onClick={() => open(i)}
                    className={cn('w-full rounded-xl border border-outline-variant px-3 py-2 text-left text-sm hover:bg-surface-container-low', ring)}>
                    <span className="block font-medium text-on-surface">{l.main}</span>
                    {l.other && <span className="block text-on-surface-variant">{l.other}</span>}
                    {l.late && <span className="block text-on-surface-variant">{l.late}</span>}
                    {!i.fitsBudget && <span className="block font-medium text-error">{t('bütçenizi aşıyor')}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          {answer.items.length > 0 && <p className="text-xs text-on-surface-variant">{t('Fiyatlar şu an için, sepette yeniden hesaplanır.')}</p>}
        </div>
      )}
    </section>
  );
}
