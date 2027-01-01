import { connection } from 'next/server';
import Link from 'next/link';
import { EXAMPLE_NOTE, PAYOUT_HOW, fetchPublicPricing, hotelMoneySentence, hotelNightExampleText, moneyRows, openingRows, payoutPromise, type PublicPricing } from '@/lib/business-money';

/** Server only variable first (inside the web container localhost is the container itself), read at request time. */
const apiBase = () => process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

/**
 * DECISIONS-3112-CONTRACT.md 10.2: the money section of /isletme. The rest of the page is prerendered; this part is read
 * at request time (never at build time, the payment service does not run then). Without an answer it is the explanation
 * without numbers, which is also the fallback shown while the rates load.
 */
export async function LiveMoneySection() {
  await connection();
  return <MoneySectionView pricing={await fetchPublicPricing(apiBase())} />;
}

export function MoneySectionView({ pricing }: { pricing: PublicPricing | null }) {
  const rows = moneyRows(pricing);
  const promise = payoutPromise(pricing);
  const hotelRate = pricing?.rates.find(r => r.vertical === 'HOTEL')?.rate;
  return (
  <section id="kazanc" className="border-y border-outline-variant bg-surface-container-lowest" data-testid="business-money">
    <div className="mx-auto max-w-5xl px-5 py-16 sm:px-10">
      <h2 className="max-w-[20ch] font-display text-4xl leading-tight text-on-surface sm:text-5xl">Kazanç ve ödeme</h2>
      {rows.length > 0 ? (
        <>
          <p className="mt-4 max-w-[56ch] text-on-surface-variant">Waylo yalnızca satış gerçekleştiğinde komisyon alar. Komisyon oranı işletme türüne göre değişir.</p>
          <ul className="mt-8 grid gap-0 border-t border-outline-variant md:grid-cols-2" data-testid="business-money-rates">
            {rows.map(r => (
              <li key={r.key} className="border-b border-outline-variant py-5 md:pr-7">
                <p className="font-display text-2xl text-on-surface">{r.label} <span className="num font-semibold tabular-nums text-primary">{r.percent}</span></p>
                {r.example && <p className="mt-1 text-sm text-on-surface-variant">{r.example}</p>}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-on-surface-variant" data-testid="business-money-note">{EXAMPLE_NOTE}</p>
        </>
      ) : (
        <p className="mt-4 max-w-[56ch] text-on-surface-variant" data-testid="business-money-no-rates">
          Komisyon oranı işletme türüne göre belirlenir. Güncel oranları şu anda gösteremiyoruz, öğrenmek için <Link href="/support?topic=BUSINESS" className="font-semibold text-primary underline">Waylo&apos;ya yazın</Link>.
        </p>
      )}
      <h3 className="mt-10 font-display text-2xl text-on-surface">Para ne zaman aktarılır?</h3>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-on-surface">
        {openingRows(pricing).map(o => <li key={o.key}><span className="font-semibold">{o.label}:</span> {o.opens}.</li>)}
      </ul>
      <p className="mt-3 max-w-[56ch] text-on-surface" data-testid="hotel-money-sentence"><span className="font-semibold">Otelde paranız:</span> {hotelMoneySentence(pricing?.payoutBusinessDays)}</p>
      {hotelRate != null && <p className="mt-2 max-w-[56ch] text-sm text-on-surface-variant" data-testid="hotel-money-example">{hotelNightExampleText(hotelRate)}</p>}
      <h3 className="mt-8 font-display text-2xl text-on-surface">Nasıl ödenir?</h3>
      <p className="mt-3 max-w-[56ch] text-on-surface">{PAYOUT_HOW} ödenir.{promise ? ` ${promise}` : ''}</p>
    </div>
  </section>
  );
}
