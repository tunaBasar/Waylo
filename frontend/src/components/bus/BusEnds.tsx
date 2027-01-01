'use client';

/**
 * i3 (01.01.2027): the seat plan shows where the front is. Above the first row the driver (left) and the front door
 * (right), below the last row "Arka". Used by the customer plan and the company's "Koltuk planı".
 */
export function BusFront({ t = (s: string) => s }: { t?: (s: string) => string }) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-dashed border-outline-variant pb-2 text-xs font-semibold text-on-surface-variant" data-testid="bus-front">
      <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="material-symbols-outlined text-base">person</span>{t('Şoför')}</span>
      <span className="text-sm text-on-surface">{t('Ön')}</span>
      <span className="inline-flex items-center gap-1">{t('Kapı')}<span aria-hidden="true" className="material-symbols-outlined text-base">door_front</span></span>
    </div>
  );
}

export function BusBack({ t = (s: string) => s }: { t?: (s: string) => string }) {
  return (
    <p className="border-t border-dashed border-outline-variant pt-2 text-center text-sm font-semibold text-on-surface-variant" data-testid="bus-back">{t('Arka')}</p>
  );
}
