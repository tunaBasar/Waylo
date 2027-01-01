'use client';

import { useId, useRef, useState } from 'react';
import { PERSONAL_DATA_MESSAGE, PERSONAL_DATA_SUBJECT } from '@/lib/account-closing';
import { Button, Card, Field, inputClass } from '@/components/partner/ui';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import {
  BODY_MAX, SUBJECT_MAX, TOPIC_ORDER, topicLabel, supportApi, validateNewTopicCase,
  type SupportCase, type SupportTopic,
} from '@/lib/support';
import { expectedReplyText } from '@/lib/support-hours';
import { useT } from '@/lib/i18n-context';
import { errorText } from '@/lib/error-text';

/**
 * "Yeni talep" without an order (PERSONA-FIXES 11.2): topic, subject, message. With fixedTopic (the partner's
 * "Waylo'ya yazın") the topic is not asked.
 */
export function SupportNewCase({ fixedTopic, initialTopic, onCreated, onCancel }: {
  fixedTopic?: SupportTopic;
  /** Preselected, still changeable ("/support?topic=BUSINESS"). */
  initialTopic?: SupportTopic;
  onCreated: (created: SupportCase, receipt: string) => void;
  onCancel?: () => void;
}) {
  const { t, lang } = useT();
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const { error, attempt, setError } = useFormError();
  const [topic, setTopic] = useState<SupportTopic | ''>(fixedTopic ?? initialTopic ?? '');
  // z6: "Verilerimi iste" arrives with the KVKK topic; subject and message are written for the customer
  const dataRequest = (fixedTopic ?? initialTopic) === 'PERSONAL_DATA';
  const [subject, setSubject] = useState(() => (dataRequest ? t(PERSONAL_DATA_SUBJECT) : ''));
  const [message, setMessage] = useState(() => (dataRequest ? t(PERSONAL_DATA_MESSAGE) : ''));
  const [busy, setBusy] = useState(false);
  const [fieldErr, setFieldErr] = useState<{ topic: string | null; subject: string | null; message: string | null }>(
    { topic: null, subject: null, message: null });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const v = validateNewTopicCase(topic, subject, message, t);
    setFieldErr(v);
    const first = v.topic ?? v.subject ?? v.message;
    if (first) { setError(first); return; }
    setBusy(true);
    setError(null);
    try {
      const res = await supportApi.open({ topic: topic as SupportTopic, subject: subject.trim(), message: message.trim() });
      const created = res.data;
      const receipt = expectedReplyText(created.createdAt ? new Date(created.createdAt) : new Date(), created.id.slice(0, 8), t);
      setSubject('');
      setMessage('');
      onCreated(created, receipt);
    } catch (err) {
      setError(errorText(err, t, lang, 'Talep oluşturulamadı'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-4">
      <form ref={formRef} onSubmit={e => void submit(e)} noValidate className="space-y-3" data-testid="support-new-form">
        <h3 className="text-sm font-semibold text-on-surface">{fixedTopic ? t('Waylo\'ya yazın') : t('Yeni talep')}</h3>
        {!fixedTopic && (
          <Field label={t('Konu')} error={fieldErr.topic}>
            <select className={inputClass} value={topic} onChange={e => setTopic(e.target.value as SupportTopic | '')}
              data-testid="support-new-topic" {...fieldErrorProps(`${uid}-err`, fieldErr.topic)}>
              <option value="">{t('Seçin')}</option>
              {TOPIC_ORDER.map(k => <option key={k} value={k}>{topicLabel(k, t)}</option>)}
            </select>
          </Field>
        )}
        <Field label={t('Başlık')} error={fieldErr.subject}>
          <input className={inputClass} maxLength={SUBJECT_MAX} value={subject} onChange={e => setSubject(e.target.value)}
            data-testid="support-new-subject" {...fieldErrorProps(`${uid}-err`, fieldErr.subject)} />
        </Field>
        <Field label={t('Mesaj')} error={fieldErr.message}>
          <textarea className={inputClass} rows={4} maxLength={BODY_MAX} value={message} onChange={e => setMessage(e.target.value)}
            data-testid="support-new-message" {...fieldErrorProps(`${uid}-err`, fieldErr.message)} />
        </Field>
        <FormError id={`${uid}-err`} message={error} attempt={attempt} scope={formRef} />
        <div className="flex gap-2">
          <Button type="submit" disabled={busy} data-testid="support-new-submit">{busy ? t('Gönderiliyor...') : t('Talebi gönder')}</Button>
          {onCancel && <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>{t('Vazgeç')}</Button>}
        </div>
      </form>
    </Card>
  );
}
