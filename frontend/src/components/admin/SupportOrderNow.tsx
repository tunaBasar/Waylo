'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { itemNowLine, orderSignature, type NowOrder } from '@/lib/support-order-now';

async function loadOrder(orderId: string): Promise<NowOrder | null> {
  const r = await api.get<{ items: NowOrder[] }>(`/api/admin/orders?code=${encodeURIComponent(orderId.slice(0, 8))}&size=50`);
  return r.data?.items?.find((o) => o.id === orderId) ?? null;
}

/**
 * COMPANY-CANCEL-HELP-CONTRACT.md 4 (D139): the order box of an admin support case ("Siparişin şu anki durumu") and the
 * beforeSend guard of SupportThread: right before a reply is sent the order is read again; when it changed since the box was
 * shown, the box shows the new state with a warning and the reply is held back (the text stays).
 */
export function useSupportOrderNow(orderId: string | null | undefined): { box: ReactNode; beforeSend: () => Promise<boolean> } {
  const [order, setOrder] = useState<NowOrder | null | undefined>(undefined);
  const [changed, setChanged] = useState(false);
  const [failed, setFailed] = useState(false);
  const seen = useRef('');
  const reload = useCallback(async () => {
    if (!orderId) return null;
    try {
      const o = await loadOrder(orderId);
      setFailed(false);
      setOrder(o);
      return o;
    } catch {
      setFailed(true);
      return undefined;
    }
  }, [orderId]);
  useEffect(() => {
    seen.current = '';
    if (!orderId) return;
    let live = true;
    loadOrder(orderId)
      .then((o) => { if (!live) return; setFailed(false); setOrder(o); seen.current = orderSignature(o); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [orderId]);
  const beforeSend = useCallback(async () => {
    if (!orderId) return true;
    const o = await reload();
    if (o === undefined) return true; // order not readable now: the reply is not held back, the box says so
    const now = orderSignature(o);
    if (now !== seen.current) {
      seen.current = now;
      setChanged(true);
      return false;
    }
    setChanged(false);
    return true;
  }, [orderId, reload]);
  const box = !orderId ? null : (
    <section className="rounded-xl border border-outline-variant bg-surface-container-low p-3 text-sm" data-testid="support-order-now">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-on-surface">Siparişin şu anki durumu</h3>
        <button type="button" onClick={() => void reload().then((o) => { if (o !== undefined) { seen.current = orderSignature(o); setChanged(false); } })}
          className="min-h-11 rounded-lg px-3 text-sm font-semibold text-primary hover:bg-surface-container active:bg-surface-container-high">Yenile</button>
      </div>
      {changed && (
        <p className="mt-1 rounded-lg bg-warning-container p-2 font-semibold text-on-warning-container" role="alert" data-testid="support-order-changed">
          Siz yazarken sipariş değişti. Cevabınız gönderilmedi, aşağıdaki güncel duruma bakıp yeniden gönderin.
        </p>
      )}
      {failed && <p className="mt-1 text-error">Sipariş şu an okunamadı.</p>}
      {order === null && !failed && <p className="mt-1 text-on-surface-variant">Sipariş bulunamadı.</p>}
      {order && (
        <ul className="mt-1 space-y-1">
          <li className="text-on-surface-variant">Sipariş durumu: {order.status}</li>
          {order.items.map((i) => <li key={i.id} className="text-on-surface" data-testid="support-order-item">{itemNowLine(i)}</li>)}
        </ul>
      )}
    </section>
  );
  return { box, beforeSend };
}
