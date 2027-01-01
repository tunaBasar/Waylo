'use client';

/** BUS-BOARDING-CONTRACT.md 2: what a bus scan did to boarding, and the way to the booking's passengers. */
import Link from 'next/link';
import { busScanText, type BusScan } from '@/lib/bus-boarding-rules';

export type { BusScan };

export function BusScanResult({ bus }: { bus: BusScan }) {
  const s = busScanText(bus);
  return (
    <div className={`space-y-2 rounded-xl p-4 ${s.warn ? 'bg-error-container text-on-error-container' : 'bg-surface-container text-on-surface'}`} role="status">
      <p className="font-semibold">{s.text}</p>
      {s.link && bus.tripId && (
        <Link href={`/partner/bus/boarding?trip=${encodeURIComponent(bus.tripId)}&booking=${encodeURIComponent(bus.bookingId)}`}
          className="inline-flex min-h-14 w-full items-center justify-center rounded-full bg-primary px-4 text-base font-semibold text-on-primary active:scale-95">
          {s.link}
        </Link>
      )}
    </div>
  );
}
