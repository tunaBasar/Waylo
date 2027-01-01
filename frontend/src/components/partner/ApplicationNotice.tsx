import Link from 'next/link';
import { applicationBanner } from '@/lib/org-application';
import type { Membership } from '@/lib/partner';

/** Application state of a PENDING organization: "Başvurunuzu tamamlayın" (draft) or "Başvurunuz inceleniyor, gönderildi dd.MM.yyyy". */
export function ApplicationNotice({ membership, waiting = 0 }: { membership: Pick<Membership, 'organizationStatus' | 'submittedAt'>; waiting?: number }) {
  const banner = applicationBanner(membership, waiting);
  if (!banner) return null;
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-3 text-sm ${banner.tone === 'warning' ? 'bg-warning-container text-on-warning-container' : 'bg-surface-container text-on-surface'}`}
      data-testid="application-notice">
      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{banner.tone === 'warning' ? 'edit_note' : 'hourglass_top'}</span>
      <span className="flex-1">{banner.text}</span>
      {banner.href && banner.action && <Link href={banner.href} className="font-semibold underline">{banner.action}</Link>}
    </div>
  );
}
