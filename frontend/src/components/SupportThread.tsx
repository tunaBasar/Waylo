'use client';

import { useEffect, useState } from 'react';
import { Button, Card, StatusPill, inputClass } from '@/components/partner/ui';
import {
  BODY_MAX, STATUS_TONE, roleLabel, statusLabel, canClose, canReply, validateMessage, reopenHint, resolvedLabel,
  type SupportCase, type SupportRole,
} from '@/lib/support';
import { useT } from '@/lib/i18n-context';
import { errorText } from '@/lib/error-text';
import { OUTCOME_NOTICE, outcomeLabel } from '@/lib/support-dispute';


export function SupportStatusPill({ status }: { status: SupportCase['status'] }) {
  const { t } = useT();
  return <StatusPill tone={STATUS_TONE[status]}>{statusLabel(status, t)}</StatusPill>;
}

class KeptError extends Error {}

/** D134: photos of a message, loaded as blobs (the endpoints need the session). */
function MessagePhotos({ ids, load }: { ids: string[]; load: (id: string) => Promise<Blob> }) {
  const { t } = useT();
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = ids.join(',');
  useEffect(() => {
    let alive = true;
    const made: string[] = [];
    for (const id of key ? key.split(',') : []) {
      load(id).then(b => {
        const u = URL.createObjectURL(b);
        made.push(u);
        if (alive) setUrls(prev => ({ ...prev, [id]: u }));
      }).catch(() => { /* the tile stays empty */ });
    }
    return () => { alive = false; made.forEach(u => URL.revokeObjectURL(u)); };
  }, [key, load]);
  return (
    <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label={t('Fotoğraflar')} data-testid="support-message-photos">
      {ids.map((id, i) => (
        <li key={id}>
          {urls[id] ? (
            <a href={urls[id]} target="_blank" rel="noreferrer" className="block min-h-11 overflow-hidden rounded-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urls[id]} alt={`${t('Fotoğraf')} ${i + 1}`} className="aspect-square w-full object-cover" />
            </a>
          ) : <div className="aspect-square w-full rounded-lg bg-surface-container" aria-label={`${t('Fotoğraf')} ${i + 1}`} />}
        </li>
      ))}
    </ul>
  );
}

/** D134: the outcome of a dispute, the same box for the customer, the company and Waylo. */
export function SupportOutcome({ outcome }: { outcome: NonNullable<SupportCase['outcome']> }) {
  const { t, locale } = useT();
  return (
    <div role="note" className="rounded-xl bg-secondary-container p-3 text-sm text-on-secondary-container" data-testid="support-outcome">
      <p className="font-semibold">
        {t('Sonuç: {outcome}', { outcome: outcomeLabel(outcome.outcome, t) })}
        {outcome.amount != null && <> · <span className="num">{new Intl.NumberFormat(locale, { style: 'currency', currency: outcome.currency ?? 'TRY', maximumFractionDigits: 2 }).format(outcome.amount)}</span></>}
      </p>
      <p className="whitespace-pre-wrap">{outcome.reason}</p>
      <p className="mt-1 text-xs opacity-80">{t(OUTCOME_NOTICE)}</p>
    </div>
  );
}

/** Thread view with reply box and optional close. Case must carry messages (detail response). */
export function SupportThread({ detail, role, onReply, onClose, loadPhoto, onNote, attach, beforeSend, ownLabel }: {
  detail: SupportCase;
  role: SupportRole;
  onReply: (body: string, photoIds?: string[]) => Promise<void>;
  onClose?: () => Promise<void>;
  /** D134: reads a photo of a message. */
  loadPhoto?: (photoId: string) => Promise<Blob>;
  /** D134 admin: a Waylo-only remark ("İç not"), sent instead of a reply when ticked. */
  onNote?: (body: string) => Promise<void>;
  /** D134 company: uploads a photo for the next answer. */
  attach?: (file: File) => Promise<string>;
  /** Asked right before a reply is sent; false stops the send (D139: the order changed while the answer was written). */
  beforeSend?: () => Promise<boolean>;
  /** s3-otobus-firmasi-3 (6): the signature of the viewer's own messages, e.g. the company's name on its case to Waylo. */
  ownLabel?: string;
}) {
  const { t, lang, locale } = useT();
  // two-digit day, month and hour everywhere (01.01.2027 09:05), like the rest of the panels
  const fmt = (iso: string) => new Date(iso).toLocaleString(locale, { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [internal, setInternal] = useState(false);
  const [photos, setPhotos] = useState<{ id: string; name: string }[]>([]);

  const run = async (fn: () => Promise<void>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      after?.();
    } catch (e) {
      // beforeSend said no: the text stays, the caller shows why
      if (e instanceof KeptError) return;
      setError(errorText(e, t, lang, 'İşlem başarısız'));
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    const invalid = validateMessage(body, t);
    if (invalid) { setError(invalid); return; }
    const text = body.trim();
    if (internal && onNote) { void run(() => onNote(text), () => { setBody(''); setInternal(false); }); return; }
    void run(async () => {
      if (beforeSend && !(await beforeSend())) throw new KeptError();
      await onReply(text, photos.map(p => p.id));
    }, () => { setBody(''); setPhotos([]); });
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-2" data-testid="support-thread">
        <h3 className="text-sm font-semibold text-on-surface" data-testid="support-thread-subject">{detail.subject}</h3>
        <SupportStatusPill status={detail.status} />
      </div>
      {role !== 'CUSTOMER' && detail.customerWrittenOnly && (
        <p className="rounded-xl bg-secondary-container p-3 text-sm font-medium text-on-secondary-container" data-testid="support-written-only">
          Müşteri yalnız yazılı iletişim istiyor: aramayın, bu talepten yazın.
        </p>
      )}
      {detail.outcome && <SupportOutcome outcome={detail.outcome} />}
      {detail.companyAskedAt && detail.status !== 'CLOSED' && (
        <p className="rounded-xl bg-tertiary-container p-3 text-sm text-on-tertiary-container" data-testid="support-company-asked">
          {role === 'PARTNER'
            ? t('Waylo yanıtınızı bekliyor. Yanıtınızı ve varsa fotoğrafları aşağıdan gönderin.')
            : t('Firmaya soru soruldu, firmanın yanıtı bekleniyor.')}
        </p>
      )}
      <ul className="space-y-2">
        {(detail.messages ?? []).map(m => (
          <li key={m.id} data-testid="support-message" data-kind={m.kind ?? 'MESSAGE'} data-internal={m.internal ? 'true' : undefined}
            className={`rounded-lg p-3 text-sm ${m.internal ? 'border border-dashed border-outline bg-surface-container-low text-on-surface' : m.authorRole === role ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container text-on-surface'}`}>
            <p className="text-[11px] font-semibold opacity-70">
              {ownLabel && m.authorRole === role ? ownLabel : roleLabel(m.authorRole, t)}
              {m.kind === 'COMPANY_QUESTION' && <> · {t('Firmaya soru')}</>}
              {m.kind === 'COMPANY_ANSWER' && <> · {t('Firmanın yanıtı')}</>}
              {m.internal && <> · {t('İç not, yalnız Waylo görür')}</>}
              {' · '}{fmt(m.createdAt)}
            </p>
            <p className="whitespace-pre-wrap">{m.body}</p>
            {loadPhoto && (m.photoIds?.length ?? 0) > 0 && <MessagePhotos ids={m.photoIds ?? []} load={loadPhoto} />}
          </li>
        ))}
      </ul>
      {canReply(detail.status, role) ? (
        <div className="space-y-2">
          <textarea className={inputClass} rows={3} maxLength={BODY_MAX} value={body} data-testid="support-reply-input"
            onChange={e => setBody(e.target.value)} placeholder={internal ? t('İç not') : t('Yanıtınız')} />
          {onNote && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={internal} onChange={e => setInternal(e.target.checked)} data-testid="support-internal" />
              {t('İç not olarak kaydet (müşteri ve firma görmez)')}
            </label>
          )}
          {attach && (
            <div className="space-y-1">
              <label className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-primary underline">
                {t('Fotoğraf ekle')}
                <input type="file" accept="image/jpeg,image/png" className="sr-only" data-testid="support-photo-input"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void run(async () => { const id = await attach(f); setPhotos(p => [...p, { id, name: f.name }]); });
                  }} />
              </label>
              {photos.length > 0 && (
                <ul className="text-xs text-on-surface-variant" data-testid="support-photo-list">
                  {photos.map(p => <li key={p.id}>{p.name}</li>)}
                </ul>
              )}
            </div>
          )}
          {role === 'CUSTOMER' && detail.status === 'ANSWERED' && (
            <p className="text-xs text-on-surface-variant" data-testid="support-reopen-hint">{reopenHint(t)}</p>
          )}
          <div className="flex gap-2">
            <Button disabled={busy} onClick={send} data-testid="support-reply-send">{t('Gönder')}</Button>
            {onClose && canClose(detail.status, role) && (
              <Button variant="secondary" disabled={busy} data-testid="support-close"
                onClick={() => void run(onClose)}>{role === 'CUSTOMER' ? resolvedLabel(t) : t('Talebi kapat')}</Button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-xs text-on-surface-variant" data-testid="support-closed-note">{t('Bu talep kapatıldı, yeni mesaj gönderilemez.')}</p>
      )}
      {error && <p className="text-xs text-error" data-testid="support-error">{error}</p>}
    </Card>
  );
}
