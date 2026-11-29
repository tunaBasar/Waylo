'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { splitErrorText } from '@/lib/split';
import { friendsApi, isLikelyEmail, FRIEND_REQUEST_NEUTRAL_TEXT, type Friend, type FriendRequests } from '@/lib/friends';

const btn = 'rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary disabled:opacity-50';
const btn2 = 'rounded-xl bg-surface-container px-3 py-1.5 text-xs font-semibold text-on-surface disabled:opacity-50';

export default function FriendsPage() {
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [requests, setRequests] = useState<FriendRequests | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    Promise.all([friendsApi.list(), friendsApi.requests()])
      .then(([f, r]) => { setFriends(f.data ?? []); setRequests(r.data ?? { incoming: [], outgoing: [] }); setError(null); })
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Arkadaslar yuklenemedi'));
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, fail: string) => {
    setBusy(true);
    setError(null);
    try { await fn(); load(); } catch (err) { setError(err instanceof ApiError ? splitErrorText(err) : fail); } finally { setBusy(false); }
  };

  const add = async () => {
    if (!isLikelyEmail(email)) { setNote('Gecerli bir e-posta girin.'); return; }
    setBusy(true);
    setError(null);
    try {
      await friendsApi.request(email);
      setNote(FRIEND_REQUEST_NEUTRAL_TEXT);
      setEmail('');
      load();
    } catch (err) {
      setNote(null);
      setError(err instanceof ApiError ? splitErrorText(err) : 'Istek gonderilemedi');
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-space-md max-w-lg mx-auto">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">Arkadaslarim</h2>
      {error && <p className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>}

      <div className="rounded-2xl bg-surface-container-lowest p-4 shadow-sm space-y-2">
        <h3 className="text-sm font-semibold text-on-surface">E-posta ile arkadas ekle</h3>
        <div className="flex gap-2">
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="ornek@eposta.com" aria-label="Arkadas e-postasi" data-testid="friend-email"
            className="min-w-0 flex-1 rounded-xl bg-surface-container-low px-3 py-2 text-sm text-on-surface" />
          <button type="button" disabled={busy} onClick={() => void add()} data-testid="friend-add" className={btn}>Istek gonder</button>
        </div>
        {note && <p className="text-xs text-on-surface-variant" data-testid="friend-note">{note}</p>}
      </div>

      {requests && requests.incoming.length > 0 && (
        <div className="rounded-2xl bg-surface-container-lowest p-4 shadow-sm space-y-2" data-testid="friend-incoming">
          <h3 className="text-sm font-semibold text-on-surface">Gelen istekler</h3>
          {requests.incoming.map(r => (
            <div key={r.id} className="flex items-center justify-between gap-2">
              <span className="text-sm text-on-surface">{r.displayName}</span>
              <span className="flex gap-2">
                <button type="button" disabled={busy} className={btn} onClick={() => void run(() => friendsApi.accept(r.id), 'Kabul edilemedi')}>Kabul et</button>
                <button type="button" disabled={busy} className={btn2} onClick={() => void run(() => friendsApi.decline(r.id), 'Reddedilemedi')}>Reddet</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {requests && requests.outgoing.length > 0 && (
        <div className="rounded-2xl bg-surface-container-lowest p-4 shadow-sm space-y-2" data-testid="friend-outgoing">
          <h3 className="text-sm font-semibold text-on-surface">Gonderilen istekler</h3>
          {requests.outgoing.map(r => (
            <div key={r.id} className="flex items-center justify-between gap-2">
              <span className="text-sm text-on-surface">{r.displayName}</span>
              <span className="text-xs text-on-surface-variant">Yanit bekleniyor</span>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-2xl bg-surface-container-lowest p-4 shadow-sm space-y-2" data-testid="friend-list">
        <h3 className="text-sm font-semibold text-on-surface">Arkadaslar</h3>
        {friends === null ? (
          !error && <p className="text-sm text-on-surface-variant">Yukleniyor...</p>
        ) : friends.length === 0 ? (
          <p className="text-sm text-on-surface-variant">Henuz arkadasiniz yok.</p>
        ) : friends.map(f => (
          <div key={f.userId} className="flex items-center justify-between gap-2">
            <span className="text-sm text-on-surface">{f.displayName}</span>
            <button type="button" disabled={busy} className={btn2}
              onClick={() => void run(() => friendsApi.remove(f.userId), 'Arkadas silinemedi')}>Sil</button>
          </div>
        ))}
      </div>
    </div>
  );
}
