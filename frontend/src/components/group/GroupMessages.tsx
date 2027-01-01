'use client';

import { useT } from '@/lib/i18n-context';
import { useState } from 'react';
import { api, ApiError, connectionErrorText } from '@/lib/api';
import { Field, inputClass } from '@/components/partner/ui';
import { MESSAGE_KIND_LABEL, type GroupMessage, type MessageKind } from '@/lib/group-offer';
import { formatDay, type GroupRequest } from '@/lib/group-request';

/**
 * COMPANY-CUSTOMERS-CONTRACT 1.4: questions, change wishes, answers and "Teyit istenen" points of one group request, and the
 * box to write one. Customer page and operations page use it with their own kinds and path; the answer is the new request.
 */
export function GroupMessages({ messages, kinds, path, offerId, onSaved, operations = false, hint, initialKind, initialBody = '', autoFocus = false }: {
  messages: GroupMessage[]; kinds: MessageKind[]; path: string; offerId?: string | null;
  onSaved: (r: GroupRequest) => void; operations?: boolean; hint?: string; initialKind?: MessageKind; autoFocus?: boolean;
  /** D151 prefilled text (the people count changed), the customer can change it before sending. */
  initialBody?: string;
}) {
  const { t, lang } = useT();
  const [kind, setKind] = useState<MessageKind>(initialKind && kinds.includes(initialKind) ? initialKind : kinds[0]);
  const [body, setBody] = useState(initialBody);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const opsAsked = messages.length > 0 && messages[messages.length - 1].kind === 'OPS_QUESTION';
  const mine = (m: GroupMessage) => (m.authorRole === 'OPERATIONS') === operations;

  const send = async () => {
    if (busy) return;
    const text = body.trim();
    if (text.length < 2 || text.length > 2000) { setError(t('Mesajınızı yazın (2 ile 2000 karakter).')); return; }
    setBusy(true); setError(null); setInfo(null);
    try {
      const r = (await api.post<GroupRequest>(path, { kind, body: text, offerId: offerId ?? null })).data;
      setBody('');
      setInfo(operations ? t('Mesaj gönderildi, müşteriye e-posta gidecek.') : t('Mesajınız operasyon ekibine iletildi. Yanıtı bu sayfada görürsünüz.'));
      onSaved(r);
    } catch (e) {
      setError(connectionErrorText(e) ? t('Bağlantı koptu, mesajın gidip gitmediğini görmek için sayfayı yenileyin.')
        : e instanceof ApiError ? t(e.message) : t('Mesaj gönderilemedi.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="group-messages" className="space-y-3 rounded-xl border border-outline-variant/60 p-4" aria-label={t('Sorular ve yanıtlar')} data-testid="group-messages">
      <h3 className="text-base font-semibold text-on-surface">{t('Sorular ve yanıtlar')}</h3>
      {hint && <p className="text-sm text-on-surface-variant">{t(hint)}</p>}
      {messages.length > 0 && (
        <ol className="space-y-2">
          {messages.map(m => (
            <li key={m.id} className={`rounded-lg p-3 text-sm ${mine(m) ? 'bg-primary-container/40' : 'bg-surface-container'}`}>
              <p className="text-xs text-on-surface-variant">
                {m.authorRole === 'OPERATIONS' ? t('Waylo operasyon') : operations ? t('Müşteri') : t('Siz')}, {t(MESSAGE_KIND_LABEL[m.kind])}
                {m.offerVersion ? `, ${t('sürüm {n}', { n: m.offerVersion })}` : ''}, {formatDay(m.createdAt, lang)}
              </p>
              <p className="whitespace-pre-line text-on-surface">{m.body}</p>
            </li>
          ))}
        </ol>
      )}
      {!operations && opsAsked && <p role="status" className="text-sm font-semibold text-on-surface">{t('Operasyon ekibi sizden bir teyit bekliyor. Aşağıdan yanıtlayın.')}</p>}
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('Mesaj türü')}>
        {kinds.map(k => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} data-testid={`msg-kind-${k.toLowerCase()}`}
            className={`min-h-11 rounded-full border px-4 text-sm font-medium ${kind === k ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant text-on-surface hover:bg-surface-container active:bg-surface-container-high'}`}>
            {t(k === 'QUESTION' ? 'Soru sor' : k === 'CHANGE' ? 'Değişiklik iste' : k === 'OPS_QUESTION' ? 'Teyit iste' : 'Yanıtla')}
          </button>
        ))}
      </div>
      <Field label={t('Mesaj')} error={error ?? undefined}>
        <textarea value={body} onChange={e => setBody(e.target.value)} rows={3} maxLength={2000} className={inputClass} autoFocus={autoFocus}
          data-testid="msg-body" aria-invalid={error ? true : undefined} />
      </Field>
      <button type="button" onClick={() => void send()} disabled={busy} data-testid="msg-send"
        className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary active:opacity-90 disabled:opacity-50">
        {busy ? t('Gönderiliyor...') : t('Gönder')}
      </button>
      {info && <p role="status" className="text-sm text-on-surface-variant">{info}</p>}
    </section>
  );
}
