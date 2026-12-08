'use client';

import { useEffect, useState } from 'react';
import { cooldownSeconds, RESEND_COOLDOWN_SECONDS } from '@/lib/email-verification';

/** D72: "Kodu tekrar gönder" with a 60 s countdown (a code was just sent when the screen opens). */
export default function ResendCodeButton({ send, onError, onSent }: {
  send: () => Promise<void>;
  onError: (message: string) => void;
  onSent?: () => void;
}) {
  const [left, setLeft] = useState(RESEND_COOLDOWN_SECONDS);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  async function handle() {
    setSending(true);
    try {
      await send();
      setLeft(RESEND_COOLDOWN_SECONDS);
      onSent?.();
    } catch (err) {
      const wait = cooldownSeconds(err);
      if (wait !== null) setLeft(wait);
      else onError(err instanceof Error ? err.message : 'Gönderilemedi');
    } finally {
      setSending(false);
    }
  }

  return (
    <button type="button" onClick={handle} disabled={sending || left > 0}
      className="text-sm text-primary font-semibold hover:text-primary-container transition-colors disabled:text-on-surface-variant disabled:cursor-not-allowed">
      {left > 0 ? `Kodu tekrar gönder (${left} sn)` : 'Kodu tekrar gönder'}
    </button>
  );
}
