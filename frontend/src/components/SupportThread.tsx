'use client';

import { useState } from 'react';
import { Button, Card, StatusPill, inputClass } from '@/components/partner/ui';
import {
  BODY_MAX, STATUS_TONE, roleLabel, statusLabel, canClose, canReply, validateMessage,
  type SupportCase, type SupportRole,
} from '@/lib/support';
import { useT } from '@/lib/i18n-context';
import { errorText } from '@/lib/error-text';


export function SupportStatusPill({ status }: { status: SupportCase['status'] }) {
  const { t } = useT();
  return <StatusPill tone={STATUS_TONE[status]}>{statusLabel(status, t)}</StatusPill>;
}

/** Thread view with reply box and optional close. Case must carry messages (detail response). */
export function SupportThread({ detail, role, onReply, onClose }: {
  detail: SupportCase;
  role: SupportRole;
  onReply: (body: string) => Promise<void>;
  onClose?: () => Promise<void>;
}) {
  const { t, lang, locale } = useT();
  const fmt = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      after?.();
    } catch (e) {
      setError(errorText(e, t, lang, 'İşlem başarısız'));
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    const invalid = validateMessage(body, t);
    if (invalid) { setError(invalid); return; }
    void run(() => onReply(body.trim()), () => setBody(''));
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-2" data-testid="support-thread">
        <h3 className="text-sm font-semibold text-on-surface" data-testid="support-thread-subject">{detail.subject}</h3>
        <SupportStatusPill status={detail.status} />
      </div>
      <ul className="space-y-2">
        {(detail.messages ?? []).map(m => (
          <li key={m.id} data-testid="support-message"
            className={`rounded-lg p-3 text-sm ${m.authorRole === role ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container text-on-surface'}`}>
            <p className="text-[11px] font-semibold opacity-70">{roleLabel(m.authorRole, t)} · {fmt(m.createdAt)}</p>
            <p className="whitespace-pre-wrap">{m.body}</p>
          </li>
        ))}
      </ul>
      {canReply(detail.status, role) ? (
        <div className="space-y-2">
          <textarea className={inputClass} rows={3} maxLength={BODY_MAX} value={body} data-testid="support-reply-input"
            onChange={e => setBody(e.target.value)} placeholder={t('Yanıtınız')} />
          <div className="flex gap-2">
            <Button disabled={busy} onClick={send} data-testid="support-reply-send">{t('Gönder')}</Button>
            {onClose && canClose(detail.status, role) && (
              <Button variant="secondary" disabled={busy} data-testid="support-close"
                onClick={() => void run(onClose)}>{t('Talebi kapat')}</Button>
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
