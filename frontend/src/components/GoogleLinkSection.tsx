'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { unwrapBody } from '@/lib/unwrap';
import { GoogleSignInButton } from '@/components/GoogleSignInButton';
import {
  googleFailedMessage, googleLinkDone, googleLinkTitle, googleLinkVisible, googleUnlinkVisible, type GoogleLinkStatus,
} from '@/lib/google-signin';
import { useT } from '@/lib/i18n-context';
import { errorText } from '@/lib/error-text';

/**
 * Settings: "Google hesabını bağla" while Google is not linked and "Google bağlantısını kaldır" once it is
 * (GOOGLE-SIGNIN-CONTRACT.md 1.4, 1.5). Renders nothing when the feature is off (the backend answers 404). Unlinking
 * needs a password first.
 */
export function GoogleLinkSection() {
  const { t, lang } = useT();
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
      setMessage(googleLinkDone(t));
      load();
    } catch (cause) {
      setMessage(errorText(cause, t, lang, googleFailedMessage(t)));
    } finally {
      setBusy(false);
    }
  }

  if (googleLinkVisible(status)) {
    return (
      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5" data-testid="google-link-section">
        <h4 className="text-sm font-semibold text-on-surface mb-2">{googleLinkTitle(t)}</h4>
        <p className="text-xs text-on-surface-variant mb-3">{t('Google hesabınızı bağlarsanız giriş sayfasında "Google ile devam et" ile hızlıca giriş yapabilirsiniz.')}</p>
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
      setMessage(t('Google bağlantısı kaldırıldı.'));
      load();
    } catch (cause) {
      setMessage(errorText(cause, t, lang, 'Bağlantı kaldırılamadı.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5" data-testid="google-link-section">
      <h4 className="text-sm font-semibold text-on-surface mb-2">{t('Google hesabı')}</h4>
      {status.hasPassword ? (
        <p className="text-xs text-on-surface-variant mb-3">{t('Bu hesap Google ile bağlı. Bağlantıyı kaldırırsanız e-posta ve şifrenizle giriş yapmaya devam edersiniz.')}</p>
      ) : (
        <p className="text-xs text-on-surface-variant mb-3">{t('Bu hesabın şifresi yok. Bağlantıyı kaldırmadan önce giriş sayfasındaki "Şifremi unuttum" ile bir şifre belirleyin.')}</p>
      )}
      <button type="button" onClick={() => void unlink()} disabled={busy || !status.hasPassword}
        className="min-h-11 rounded-xl bg-surface-container px-4 py-2 text-xs font-medium text-on-surface disabled:opacity-50">
        {t('Google bağlantısını kaldır')}
      </button>
      {message && <p role="status" className="mt-2 text-xs text-on-surface-variant">{message}</p>}
    </div>
  );
}
