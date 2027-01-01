'use client';

import { useEffect, useState } from 'react';
import { cooldownSeconds, RESEND_COOLDOWN_SECONDS } from '@/lib/email-verification';
import { useT } from '@/lib/i18n-context';
import { errorText } from '@/lib/error-text';

/**
 * D72: "Kodu tekrar gönder" with a 60 s countdown (a code was just sent when the screen opens). z6: after a resend it says
 * "Yeni kod gönderildi." itself, and onSent lets the screen clear the old error.
 */
export default function ResendCodeButton({ send, onError, onSent }: {
  send: () => Promise<void>;
  onError: (message: string) => void;
  onSent?: () => void;
}) {
  const { t, lang } = useT();
  const [left, setLeft] = useState(RESEND_COOLDOWN_SECONDS);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(s => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  async function handle() {
    setSending(true);
    setSent(false);
    try {
      await send();
      setLeft(RESEND_COOLDOWN_SECONDS);
      setSent(true);
      onSent?.();
    } catch (err) {
      const wait = cooldownSeconds(err);
      if (wait !== null) setLeft(wait);
      else onError(errorText(err, t, lang, 'Gönderilemedi'));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
    <button type="button" onClick={handle} disabled={sending || left > 0}
      className="text-sm text-primary font-semibold hover:text-primary-hover transition-colors disabled:text-on-surface-variant disabled:cursor-not-allowed">
      {left > 0 ? t('Kodu tekrar gönder ({secondsLeft} sn)', { secondsLeft: left }) : t('Kodu tekrar gönder')}
    </button>
    {sent && <p role="status" className="text-sm text-on-surface-variant" data-testid="code-resent">{t('Yeni kod gönderildi.')}</p>}
    </>
  );
}
