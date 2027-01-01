'use client';

import { useT } from '@/lib/i18n-context';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { StatusChip } from '@/components/partner/ui';
import { STATUS_LABEL, shownStatus, STATUS_TONE, formatDay, groupPaths, peopleText, requestCode, type GroupRequest } from '@/lib/group-request';

/** DECISIONS-3112-CONTRACT 7.3: the customer's group requests, newest first. */
export default function MyGroupRequestsPage() {
  const { t, lang } = useT();
  const [rows, setRows] = useState<GroupRequest[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    api.get<GroupRequest[]>(groupPaths.mine).then(r => { if (alive) setRows(r.data ?? []); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-space-md">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-on-surface">{t('Grup taleplerim')}</h1>
        <Link href="/kurumsal" className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary active:opacity-90">
          {t('Yeni grup talebi')}
        </Link>
      </header>
      {failed && <p role="alert" className="text-sm text-error">{t('Talepler yüklenemedi. Sayfayı yenileyin.')}</p>}
      {!failed && rows === null && <p role="status" className="text-sm text-on-surface-variant">{t('Yükleniyor...')}</p>}
      {rows && rows.length === 0 && (
        <p className="rounded-xl bg-surface-container p-4 text-sm text-on-surface-variant">
          {t('Henüz grup talebiniz yok.')} <Link href="/kurumsal" className="font-medium text-primary underline">{t('Daha kalabalık mısınız? Grup teklifi isteyin.')}</Link>
        </p>
      )}
      {rows && rows.length > 0 && (
        <ul className="divide-y divide-outline-variant/40 rounded-xl border border-outline-variant/40 bg-surface-container-lowest" data-testid="group-request-list">
          {rows.map(r => (
            <li key={r.id}>
              <Link href={`/kurumsal/talepler/${encodeURIComponent(r.id)}`}
                className="flex min-h-11 flex-col gap-1 px-4 py-3 hover:bg-surface-container active:bg-surface-container-high">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="break-words font-semibold text-on-surface">{r.organizationName}, {r.destination} <span className="font-mono text-sm font-normal text-on-surface-variant">{requestCode(r.id)}</span></span>
                  <StatusChip tone={STATUS_TONE[shownStatus(r)]}>{t(STATUS_LABEL[shownStatus(r)])}</StatusChip>
                </span>
                <span className="text-sm text-on-surface-variant">{formatDay(r.startDate, lang)} - {formatDay(r.endDate, lang)}, {peopleText(r, t)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
