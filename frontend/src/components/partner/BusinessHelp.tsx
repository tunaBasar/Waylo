import Link from 'next/link';
import { BUSINESS_HELP, BUSINESS_HELP_ANCHOR } from '@/lib/partner-help';

/** D137 item 7: "İşletmeler için" on /yardim, opened from every hotel panel page (menu "Yardım"). Turkish only (9.3). */
export function BusinessHelp() {
  return (
    <section id={BUSINESS_HELP_ANCHOR} aria-labelledby="faq-isletmeler" className="scroll-mt-4 space-y-2" data-testid="business-help">
      <h3 id="faq-isletmeler" className="text-base font-semibold text-on-surface">İşletmeler için</h3>
      <div className="divide-y divide-outline-variant/40 rounded-xl border border-outline-variant/40 bg-surface-container-lowest">
        {BUSINESS_HELP.map(i => (
          <details key={i.q} className="group px-4 py-3">
            <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-medium text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{i.q}</summary>
            <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-on-surface-variant">{i.a}</p>
            {i.href && <Link href={i.href} className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">{i.link}</Link>}
          </details>
        ))}
      </div>
    </section>
  );
}
