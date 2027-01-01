'use client';

import { useCallback, useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button, Card } from '@/components/partner/ui';
import { SupportStatusPill, SupportThread } from '@/components/SupportThread';
import { capabilitiesText, caseOrigin, hasNewAnswer, supportApi, topicFromParam, type SupportCapabilities, type SupportCase } from '@/lib/support';
import { SupportNewCase } from '@/components/SupportNewCase';
import { SupportOrderState } from '@/components/SupportOrderState';
import { disputeApi } from '@/lib/support-dispute';
import { SUPPORT_HOURS_TEXT } from '@/lib/support-hours';
import Link from 'next/link';
import { useT } from '@/lib/i18n-context';
import { tNode } from '@/lib/i18n-node';
import { errorText } from '@/lib/error-text';


export default function CustomerSupportPage() {
  return <Suspense fallback={null}><CustomerSupport /></Suspense>;
}

const SEEN_KEY = 'waylo.support.seen.v1';

function readSeen(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, string>; } catch { return {}; }
}

function CustomerSupport() {
  const { t, lang, locale } = useT();
  const fmt = (iso: string) => new Date(iso).toLocaleString(locale, { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' });
  const topicParam = topicFromParam(useSearchParams().get('topic'));
  const [cap, setCap] = useState<SupportCapabilities | null>(null);
  const [capFailed, setCapFailed] = useState(false);
  const [cases, setCases] = useState<SupportCase[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<SupportCase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(!!topicParam);
  const [receipt, setReceipt] = useState<string | null>(null);
  // A2: when the customer last opened each case, on this device
  // lazy initial state: the case list renders only after its fetch, so the server pass never shows a mark
  const [seen, setSeen] = useState<Record<string, string>>(readSeen);
  const [writtenOnly, setWrittenOnly] = useState<boolean | null>(null);
  useEffect(() => {
    supportApi.myContactPreference().then(r => setWrittenOnly(r.data.writtenOnly)).catch(() => setWrittenOnly(null));
  }, []);
  const markSeen = useCallback((id: string) => {
    setSeen(prev => {
      const next = { ...prev, [id]: new Date().toISOString() };
      try { localStorage.setItem(SEEN_KEY, JSON.stringify(next)); } catch { /* private mode: the mark stays for this visit */ }
      return next;
    });
  }, []);
  const toggleWrittenOnly = (v: boolean) => {
    setWrittenOnly(v);
    supportApi.setMyContactPreference(v).then(r => setWrittenOnly(r.data.writtenOnly))
      .catch((e: unknown) => { setWrittenOnly(!v); setError(errorText(e, t, lang, 'Tercih kaydedilemedi')); });
  };

  const loadList = useCallback(() => {
    supportApi.myList().then(r => { setCases(r.data); setError(null); })
      .catch((e: unknown) => setError(errorText(e, t, lang, 'Talepler yüklenemedi')));
  }, [t, lang]);

  useEffect(() => {
    supportApi.capabilities().then(r => setCap(r.data)).catch(() => setCapFailed(true));
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (!selected) return;
    let alive = true;
    supportApi.myGet(selected).then(r => { if (alive) { setDetail(r.data); markSeen(r.data.id); } })
      .catch((e: unknown) => { if (alive) setError(errorText(e, t, lang, 'Talep yüklenemedi')); });
    return () => { alive = false; };
  }, [selected, t, lang, markSeen]);

  const shown = detail && detail.id === selected ? detail : null;

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">{t('Destek taleplerim')}</h2>
      <p className="text-sm text-on-surface-variant" data-testid="support-hours">{t(SUPPORT_HOURS_TEXT)}{' '}{tNode(t, 'Sorularınızın cevabı {link} olabilir.', 'link', <Link href="/yardim" className="font-medium text-primary underline">{t('Yardım sayfasında')}</Link>)}</p>
      {writtenOnly !== null && (
        <label className="flex items-start gap-2 text-sm text-on-surface" data-testid="support-written-only-toggle">
          <input type="checkbox" className="mt-1" checked={writtenOnly} onChange={e => toggleWrittenOnly(e.target.checked)} />
          <span>{t('Bana yalnız yazın, aramayın.')}<span className="block text-xs text-on-surface-variant">{t('Destek ekibimiz ve işletmeler bu tercihi talebinizin yanında görür.')}</span></span>
        </label>
      )}
      {capFailed && <p className="text-xs text-on-surface-variant" data-testid="side-data-note">{t('Destek kapsamı bilgisi şu an yüklenemedi.')}</p>}
      {cap && <p className="rounded-xl bg-tertiary-container p-3 text-sm text-on-tertiary-container" data-testid="support-capabilities">{capabilitiesText(cap, t)}</p>}
      {error && <p className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {receipt && <p className="rounded-xl bg-tertiary-container p-3 text-sm text-on-tertiary-container" data-testid="support-new-receipt">{receipt}</p>}
      {creating ? (
        <SupportNewCase initialTopic={topicParam} onCancel={() => setCreating(false)}
          onCreated={(c, r) => { setCreating(false); setReceipt(r); setSelected(c.id); setDetail(null); loadList(); }} />
      ) : (
        <Button type="button" onClick={() => { setCreating(true); setReceipt(null); }} data-testid="support-new-open">{t('Yeni talep')}</Button>
      )}
      {cases && cases.length === 0 && !error && (
        <p className="text-sm text-on-surface-variant" data-testid="support-empty">{t('Henüz destek talebiniz yok. Yeni talep açabilir ya da bir siparişinizden talep oluşturabilirsiniz.')}</p>
      )}
      <div className="space-y-2">
        {(cases ?? []).map(c => (
          <button key={c.id} type="button" onClick={() => setSelected(c.id)} data-testid="support-case-row" className="block w-full text-left">
            <Card className="p-3 flex items-center justify-between gap-2">
              <span>
                <span className="block text-sm font-medium text-on-surface">{c.subject}</span>
                <span className="block text-xs text-on-surface-variant">{caseOrigin(c, t)} · {fmt(c.updatedAt)}</span>
              </span>
              <span className="flex items-center gap-2">
                {hasNewAnswer(c, seen) && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-on-primary" data-testid="support-new-answer">{t('Yeni yanıt')}</span>}
                <SupportStatusPill status={c.status} />
              </span>
            </Card>
          </button>
        ))}
      </div>
      {shown && <SupportOrderState orderId={shown.orderId} />}
      {shown && (
        <SupportThread detail={shown} role="CUSTOMER"
          loadPhoto={photoId => disputeApi.myPhoto(shown.id, photoId)}
          onReply={async body => { setDetail((await supportApi.myReply(shown.id, body)).data); loadList(); }}
          onClose={async () => { setDetail((await supportApi.myClose(shown.id)).data); loadList(); }} />
      )}
    </div>
  );
}