'use client';

/** The count line and "Daha fazla göster" under a paged admin list. */
import { Button } from '@/components/panel';
import { pageCount } from '@/lib/admin-paging';

export function MoreRows({ shown, total, noun, busy, onMore }: {
  shown: number; total: number; noun: string; busy: boolean; onMore: () => void;
}) {
  const c = pageCount(shown, total, noun);
  return (
    <div className="space-y-2">
      <p className="text-sm text-on-surface-variant" role="status">{c.text}</p>
      {c.more && (
        <Button type="button" variant="secondary" className="min-h-12 w-full" disabled={busy} onClick={onMore}>
          {busy ? 'Yükleniyor...' : 'Daha fazla göster'}
        </Button>
      )}
    </div>
  );
}
