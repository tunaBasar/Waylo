'use client';

import Link from 'next/link';
import { tagText, type PackagePreset } from '@/lib/curated-packages';

/** Small "Hazır paket: {title}" banner on the planner steps while a package preset is active. */
export function PackagePlanBanner({ preset }: { preset: PackagePreset | null | undefined }) {
  if (!preset) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary-container px-4 py-2 text-sm text-on-primary-container" data-testid="plan-package-banner">
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">luggage</span>
        <span className="font-medium">{tagText(preset.title)}</span>
      </span>
      <Link href={`/paketler/${encodeURIComponent(preset.id)}`} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">Paket ayrıntıları</Link>
    </div>
  );
}

/** "Pakette" badge next to a preselected choice. */
export function PackageBadge({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-on-primary ${className}`} data-testid="package-badge">
      <span aria-hidden="true" className="material-symbols-outlined text-[14px]">luggage</span>
      Pakette
    </span>
  );
}
