'use client';

import { useEffect, useRef, useState } from 'react';
import { googleButtonText, googleButtonVisible, googleClientId, googleFailedMessage } from '@/lib/google-signin';
import { keepDraftForRedirect, restoreDraftAfterRedirect } from '@/lib/form-draft-redirect';
import { useT } from '@/lib/i18n-context';

interface GoogleId {
  initialize: (cfg: { client_id: string; callback: (r: { credential?: string }) => void }) => void;
  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
}
declare global {
  interface Window { google?: { accounts: { id: GoogleId } } }
}

const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

/**
 * Official Google Identity Services button ("Google ile devam et"). Renders nothing, and never loads Google's script,
 * unless NEXT_PUBLIC_GOOGLE_CLIENT_ID is set. The ID token goes to the caller, which posts it to /api/auth/google.
 */
export function GoogleSignInButton({ onCredential, onError }: {
  onCredential: (idToken: string) => void | Promise<void>;
  onError?: (message: string) => void;
}) {
  const { t } = useT();
  const clientId = googleClientId(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(() => typeof window !== 'undefined' && !!window.google?.accounts?.id);
  const cb = useRef(onCredential);
  const err = useRef(onError);
  useEffect(() => { cb.current = onCredential; err.current = onError; });
  // Live run 31.12: Google may leave the page; a typed booking form is kept through it (no identity numbers).
  useEffect(() => { if (googleButtonVisible(clientId)) { restoreDraftAfterRedirect(); keepDraftForRedirect(); } }, [clientId]);

  useEffect(() => {
    if (!googleButtonVisible(clientId)) return;
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    if (window.google?.accounts?.id) return;
    const s = existing ?? Object.assign(document.createElement('script'), { src: SCRIPT_SRC, async: true, defer: true });
    const onLoad = () => setReady(true);
    const onFail = () => err.current?.(googleFailedMessage(t));
    s.addEventListener('load', onLoad);
    s.addEventListener('error', onFail);
    if (!existing) document.head.appendChild(s);
    return () => { s.removeEventListener('load', onLoad); s.removeEventListener('error', onFail); };
  }, [clientId, t]);

  useEffect(() => {
    if (!ready || !host.current || !window.google?.accounts?.id) return;
    const gid = window.google.accounts.id;
    gid.initialize({
      client_id: clientId,
      callback: r => {
        if (r.credential) void cb.current(r.credential);
        else err.current?.(googleFailedMessage(t));
      },
    });
    const dark = document.documentElement.classList.contains('dark');
    gid.renderButton(host.current, { type: 'standard', theme: dark ? 'filled_black' : 'outline', size: 'large', text: 'continue_with', shape: 'pill', locale: 'tr', width: 320 });
  }, [ready, clientId, t]);

  if (!googleButtonVisible(clientId)) return null;
  return <div ref={host} className="flex min-h-11 justify-center" data-testid="google-signin" aria-label={googleButtonText(t)} />;
}
