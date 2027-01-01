'use client';

import { useEffect, useState } from 'react';
import { Button, Card, Field, inputClass } from '@/components/partner/ui';
import { useToast } from '@/components/Toast';
import { api, ApiError } from '@/lib/api';
import { arrivalLines, type ArrivalFacts } from '@/lib/hotel-arrival';

/**
 * D149: the hotel's arrival facts, entered by the owner beside address and stars. Every field may stay empty: then the
 * guest reads "Otel giriş saatini belirtmedi, özel istekle sorun", nothing is assumed. Partner screens stay Turkish.
 * The phone (D142) is kept as it is and sent back unchanged.
 */
type Form = { checkInFrom: string; checkInUntil: string; checkOutUntil: string; extrasDeposit: '' | 'YES' | 'NO'; extrasDepositText: string };
type Stored = ArrivalFacts & { phone?: string | null };

const EMPTY: Form = { checkInFrom: '', checkInUntil: '', checkOutUntil: '', extrasDeposit: '', extrasDepositText: '' };
const url = (id: string) => `/api/hotels/${encodeURIComponent(id)}/arrival-facts`;

export function HotelArrivalFields({ hotelId }: { hotelId: string }) {
  const toast = useToast();
  const [stored, setStored] = useState<Stored | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    api.get<Stored>(url(hotelId)).then(r => {
      if (!alive) return;
      const d = r.data ?? {};
      setStored(d);
      setForm({
        checkInFrom: d.checkInFrom ?? '', checkInUntil: d.checkInUntil ?? '', checkOutUntil: d.checkOutUntil ?? '',
        extrasDeposit: d.extrasDeposit ?? '', extrasDepositText: d.extrasDepositText ?? '',
      });
    }).catch(() => { if (alive) setStored({}); });
    return () => { alive = false; };
  }, [hotelId]);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm(f => ({ ...f, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = {
        phone: stored?.phone ?? null,
        checkInFrom: form.checkInFrom || null, checkInUntil: form.checkInUntil || null, checkOutUntil: form.checkOutUntil || null,
        extrasDeposit: form.extrasDeposit || null,
        extrasDepositText: form.extrasDeposit === 'YES' ? form.extrasDepositText.trim() || null : null,
      };
      const r = await api.put<Stored>(url(hotelId), body);
      setStored(r.data);
      toast.success('Geliş bilgileri kaydedildi');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Geliş bilgileri kaydedilemedi');
    } finally {
      setSaving(false);
    }
  };

  if (!stored) return null;
  const preview = arrivalLines({ ...form, extrasDeposit: form.extrasDeposit || null });
  return (
    <div data-testid="hotel-arrival-fields"><Card className="p-4">
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <h3 className="text-base font-semibold text-on-surface">Giriş, çıkış ve depozito</h3>
          <p className="text-xs text-on-surface-variant">Önerilir. Misafir otel sayfasında, teklifte, siparişte ve rezervasyon belgesinde görür. Boş bırakırsanız “belirtilmedi” yazar.</p>
        </div>
        <Field label="Giriş en erken"><input type="time" className={inputClass} value={form.checkInFrom} onChange={set('checkInFrom')} /></Field>
        <Field label="Giriş en geç (boş: belirtilmedi)"><input type="time" className={inputClass} value={form.checkInUntil} onChange={set('checkInUntil')} /></Field>
        <Field label="Çıkış en geç"><input type="time" className={inputClass} value={form.checkOutUntil} onChange={set('checkOutUntil')} /></Field>
        <Field label="Ekstralar için depozito (kart ya da nakit)">
          <select className={inputClass} value={form.extrasDeposit} onChange={set('extrasDeposit')}>
            <option value="">Belirtilmedi</option>
            <option value="YES">Evet, alınır</option>
            <option value="NO">Hayır, alınmaz</option>
          </select>
        </Field>
        {form.extrasDeposit === 'YES' && (
          <div className="sm:col-span-2"><Field label="Tutar ya da kural (örn. gecelik 500 TL, kartla provizyon)">
            <input className={inputClass} maxLength={120} value={form.extrasDepositText} onChange={set('extrasDepositText')} />
          </Field></div>
        )}
        <ul className="sm:col-span-3 list-disc pl-5 text-xs text-on-surface-variant" data-testid="hotel-arrival-preview">
          {preview.map(l => <li key={l}>{l}</li>)}
        </ul>
        <div className="sm:col-span-3"><Button type="submit" icon="check" disabled={saving}>{saving ? 'Kaydediliyor' : 'Kaydet'}</Button></div>
      </form>
    </Card></div>
  );
}
