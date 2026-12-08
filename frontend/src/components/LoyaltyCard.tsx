'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { balanceText, historyRows, type MyLoyalty } from '@/lib/loyalty';

const day = (iso: string) => new Date(iso).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });

/** LOYALTY-CONTRACT.md 5: balance in points and TL, "Nasıl çalışır?" and the ledger history (profile). */
export function LoyaltyCard() {
  const [data, setData] = useState<MyLoyalty | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    api.get<MyLoyalty>('/api/customers/me/loyalty?size=20')
      .then(r => { if (alive && r.success && r.data) setData(r.data); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  if (failed) return <p className="text-sm text-on-surface-variant">Puan bilgisi şu an alınamadı.</p>;
  if (!data) return null;
  return (
    <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 space-y-3" data-testid="loyalty-card">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-on-surface">Puanlarım</h4>
        <span className="text-sm font-semibold text-primary" data-testid="loyalty-balance">{balanceText(data.points)}</span>
      </div>
      {data.heldPoints > 0 && (
        <p className="text-xs text-on-surface-variant">{data.heldPoints.toLocaleString('tr-TR')} puan ödemesi bekleyen siparişte ayrıldı.</p>
      )}
      <button type="button" onClick={() => setOpen(o => !o)} className="text-xs font-medium text-primary" aria-expanded={open}>
        Nasıl çalışır?
      </button>
      {open && (
        <ul className="list-disc pl-5 text-xs text-on-surface-variant space-y-1">
          {data.howItWorks.map(t => <li key={t}>{t}</li>)}
        </ul>
      )}
      {data.history.length === 0 ? (
        <p className="text-xs text-on-surface-variant">Henüz puan hareketi yok.</p>
      ) : (
        <ul className="divide-y divide-outline-variant/40 text-sm" data-testid="loyalty-history">
          {historyRows(data.history).map(r => (
            <li key={r.id} className="flex items-center justify-between py-2">
              <span className="text-on-surface-variant"><span className="text-xs">{day(r.createdAt)}</span> · {r.text}</span>
              <span className={`num font-semibold ${r.delta.startsWith('-') ? 'text-error' : 'text-success'}`}>{r.delta}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
