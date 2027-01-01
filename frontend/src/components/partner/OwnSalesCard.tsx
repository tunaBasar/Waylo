'use client';

/**
 * "Kendi satışımı ekle" and the list of rooms the hotel sold itself (D123 4.1), shown under the calendar grid.
 * Saving is atomic on the server: it books every night or none and names the first night without a free room.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Card } from '@/components/partner/ui';
import { type RoomType } from '@/lib/partner';
import { OWN_SALE_ANCHOR, OWN_SALE_BUTTON, OWN_SALE_SOURCE_LABEL, ownSaleSummary, type OwnSale } from '@/lib/own-sales';
import { ownSalesApi } from '@/lib/own-sales-api';
import { OwnSaleGuestEdit } from './OwnSaleGuestEdit';
import { OwnSaleQuickForm, ownSaleErrorMessage as errorText } from './OwnSaleQuickForm';

export function OwnSalesCard({ hotelId, roomTypes, roomTypeId, from, to, today, disabled, onChanged }: {
  hotelId: string; roomTypes: RoomType[]; roomTypeId: string | null; from: string; to: string; today: string;
  disabled: boolean; onChanged: () => void;
}) {
  const toast = useToast();
  const [sales, setSales] = useState<OwnSale[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const running = useRef(false);

  const load = useCallback(async () => {
    try {
      setSales((await ownSalesApi.list(hotelId, from, to)).data ?? []);
      setLoadError(null);
    } catch (e) {
      setLoadError(errorText(e, 'Satışlarınız yüklenemedi'));
    }
  }, [hotelId, from, to]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(); });
    return () => { cancelled = true; };
  }, [load]);

  // /partner/calendar#telefon-rezervasyonu (orders page, calendar header) opens the form
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash !== `#${OWN_SALE_ANCHOR}`) return;
      setOpen(true);
      cardRef.current?.scrollIntoView({ block: 'start' });
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, [roomTypeId]);

  async function takeBack(s: OwnSale) {
    if (running.current) return;
    if (!window.confirm(`${ownSaleSummary(s)} satışını geri almak istiyor musunuz? Odalar yeniden satışa açılır.`)) return;
    running.current = true;
    setBusy(true);
    try {
      await ownSalesApi.cancel(hotelId, s.id);
      toast.success('Satış geri alındı, odalar yeniden satışta.');
      await load();
      onChanged();
    } catch (e) {
      toast.error(errorText(e, 'Satış geri alınamadı'));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const rtName = (id: string) => roomTypes.find(r => r.id === id)?.name ?? 'Oda tipi';
  const active = sales.filter(s => !s.cancelledAt);

  return (
    <div ref={cardRef} id={OWN_SALE_ANCHOR} className="scroll-mt-4">
    <Card className="p-3 space-y-3" data-testid="own-sales">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[200px]">
          <h2 className="font-medium text-on-surface">Telefon ve resepsiyon rezervasyonları</h2>
          <p className="text-xs text-on-surface-variant">Telefonla veya resepsiyonda sattığınız odaları girin, Waylo bu odaları satmaz.</p>
        </div>
        <Button variant="secondary" icon="add" className="min-h-11" disabled={disabled || busy} aria-expanded={open}
          onClick={() => setOpen(o => !o)}>
          {OWN_SALE_BUTTON}
        </Button>
      </div>

      {open && (
        <OwnSaleQuickForm hotelId={hotelId} roomTypes={roomTypes} roomTypeId={roomTypeId} today={today}
          onCancel={() => setOpen(false)} onSaved={async () => { setOpen(false); await load(); onChanged(); }} />
      )}

      {loadError ? (
        <p className="text-sm text-error">{loadError}</p>
      ) : active.length === 0 ? (
        <p className="text-sm text-on-surface-variant">Bu tarihlerde girdiğiniz satış yok.</p>
      ) : (
        <ul className="divide-y divide-outline-variant/50">
          {active.map(s => (
            <li key={s.id} className="py-2 flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[200px] text-sm">
                <div className="font-medium text-on-surface">{rtName(s.roomTypeId)}: {ownSaleSummary(s)}</div>
                {(s.guestName || s.note || s.guestPhone || s.persons || s.source) && (
                  <div className="text-xs text-on-surface-variant">{[s.guestName, s.guestPhone, s.persons ? `${s.persons} kişi` : null,
                    s.source ? OWN_SALE_SOURCE_LABEL[s.source] : null, s.note].filter(Boolean).join(', ')}</div>
                )}
                {editingId === s.id && (
                  <OwnSaleGuestEdit hotelId={hotelId} sale={s} onDone={async saved => { setEditingId(null); if (saved) await load(); }} />
                )}
              </div>
              <Button variant="ghost" icon="edit" className="min-h-11" disabled={busy} onClick={() => setEditingId(s.id)}>Bilgileri düzelt</Button>
              <Button variant="ghost" icon="undo" className="min-h-11" disabled={disabled || busy} onClick={() => takeBack(s)}>Geri al</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
    </div>
  );
}
