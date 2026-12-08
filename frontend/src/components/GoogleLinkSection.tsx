'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '@/lib/api';
import { unwrapBody } from '@/lib/unwrap';
import { GoogleSignInButton } from '@/components/GoogleSignInButton';
import {
  GOOGLE_FAILED_MESSAGE, GOOGLE_LINK_DONE, GOOGLE_LINK_TITLE, googleLinkVisible, googleUnlinkVisible, type GoogleLinkStatus,
} from '@/lib/google-signin';

/**
 * Settings: "Google hesabını bağla" while Google is not linked and "Google bağlantısını kaldır" once it is
 * (GOOGLE-SIGNIN-CONTRACT.md 1.4, 1.5). Renders nothing when the feature is off (the backend answers 404). Unlinking
 * needs a password first.
 */
export function GoogleLinkSection() {
  const [status, setStatus] = useState<GoogleLinkStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(() => {
    api.get<GoogleLinkStatus>('/api/me/google')
      .then(r => setStatus(unwrapBody<GoogleLinkStatus>(r)))
      .catch(() => setStatus(null));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function link(idToken: string) {
    setBusy(true);
    setMessage('');
    try {
      await api.post('/api/me/google', { idToken });
      setMessage(GOOGLE_LINK_DONE);
      load();
    } catch (cause) {
      setMessage(cause instanceof ApiError && cause.message ? cause.message : GOOGLE_FAILED_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  if (googleLinkVisible(status)) {
    return (
      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5" data-testid="google-link-section">
        <h4 className="text-sm font-semibold text-on-surface mb-2">{GOOGLE_LINK_TITLE}</h4>
        <p className="text-xs text-on-surface-variant mb-3">Google hesabınızı bağlarsanız giriş sayfasında &quot;Google ile devam et&quot; ile hızlıca giriş yapabilirsiniz.</p>
        <div aria-busy={busy}>
          <GoogleSignInButton onCredential={link} onError={setMessage} />
        </div>
        {message && <p role="status" className="mt-2 text-xs text-on-surface-variant">{message}</p>}
      </div>
    );
  }
  if (!status || !googleUnlinkVisible(status)) return null;

  async function unlink() {
    setBusy(true);
    setMessage('');
    try {
      await api.del('/api/me/google');
      setMessage('Google bağlantısı kaldırıldı.');
      load();
    } catch (cause) {
      setMessage(cause instanceof ApiError && cause.message ? cause.message : 'Bağlantı kaldırılamadı.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5" data-testid="google-link-section">
      <h4 className="text-sm font-semibold text-on-surface mb-2">Google hesabı</h4>
      {status.hasPassword ? (
        <p className="text-xs text-on-surface-variant mb-3">Bu hesap Google ile bağlı. Bağlantıyı kaldırırsanız e-posta ve şifrenizle giriş yapmaya devam edersiniz.</p>
      ) : (
        <p className="text-xs text-on-surface-variant mb-3">Bu hesabın şifresi yok. Bağlantıyı kaldırmadan önce giriş sayfasındaki &quot;Şifremi unuttum&quot; ile bir şifre belirleyin.</p>
      )}
      <button type="button" onClick={() => void unlink()} disabled={busy || !status.hasPassword}
        className="min-h-11 rounded-xl bg-surface-container px-4 py-2 text-xs font-medium text-on-surface disabled:opacity-50">
        Google bağlantısını kaldır
      </button>
      {message && <p role="status" className="mt-2 text-xs text-on-surface-variant">{message}</p>}
    </div>
  );
}
