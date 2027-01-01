'use client';

/** D143: partner forms for the pet rule. Hotel: kilos, animals, fee per night paid at the hotel, rooms. Car: one text. */
import { useEffect, useState } from 'react';
import { type HotelPetRule } from '@/lib/pet-rules';
import { petRulesApi } from '@/lib/pet-rules-api';
import { useToast } from '@/components/Toast';
import { Button, Section, inputClass } from '@/components/partner/ui';

const GUIDE_DOG = 'Rehber köpek evcil hayvan sayılmaz: yasa gereği her zaman ve ücretsiz kabul edilir, bu kurallar ona uygulanmaz.';

export function HotelPetRuleForm({ hotelId }: { hotelId: string }) {
  const toast = useToast();
  const [kg, setKg] = useState('');
  const [kinds, setKinds] = useState('');
  const [fee, setFee] = useState('');
  const [rooms, setRooms] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    petRulesApi.hotel(hotelId).then(r => {
      if (!alive || !r) return;
      setKg(r.maxKg == null ? '' : String(r.maxKg)); setKinds(r.kinds ?? '');
      setFee(r.feePerNight == null ? '' : String(r.feePerNight)); setRooms(r.rooms ?? '');
    }).catch(() => { /* empty form */ });
    return () => { alive = false; };
  }, [hotelId]);

  async function save() {
    if (saving) return;
    const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));
    const body: HotelPetRule = { maxKg: num(kg), kinds: kinds.trim() || null, feePerNight: num(fee), rooms: rooms.trim() || null };
    if ((body.maxKg != null && !(body.maxKg >= 1 && body.maxKg <= 100)) || (body.feePerNight != null && !(body.feePerNight >= 0))) {
      toast.error('Kilo 1-100, ücret 0 veya daha fazla olmalı');
      return;
    }
    setSaving(true);
    try { await petRulesApi.saveHotel(hotelId, body); toast.success('Evcil hayvan kuralı kaydedildi'); }
    catch { toast.error('Kaydedilemedi'); }
    finally { setSaving(false); }
  }

  return (
    <div id="evcil-hayvan" className="scroll-mt-24"><Section title="Evcil hayvan kuralı" bodyClassName="space-y-3">
      <p className="text-xs text-on-surface-variant">
        Otel sayfasında, teklifte ve siparişte görünür. Boş bıraktığınız bilgi için müşteri &quot;Kuralı otele sorun&quot; görür.
        Ücret otelde ödenir, Waylo fiyatına eklenmez. {GUIDE_DOG}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm"><span className="block text-xs font-medium text-on-surface-variant">Hangi hayvanlar</span>
          <input className={inputClass} maxLength={120} placeholder="Köpek, kedi (kabul etmiyorsanız: Yok)" value={kinds} onChange={e => setKinds(e.target.value)} data-testid="pet-kinds" /></label>
        <label className="block space-y-1 text-sm"><span className="block text-xs font-medium text-on-surface-variant">En fazla kilo</span>
          <input className={inputClass} inputMode="numeric" value={kg} onChange={e => setKg(e.target.value)} data-testid="pet-kg" /></label>
        <label className="block space-y-1 text-sm"><span className="block text-xs font-medium text-on-surface-variant">Gecelik ücret (₺, otelde ödenir, 0 = ücretsiz)</span>
          <input className={inputClass} inputMode="decimal" value={fee} onChange={e => setFee(e.target.value)} data-testid="pet-fee" /></label>
        <label className="block space-y-1 text-sm"><span className="block text-xs font-medium text-on-surface-variant">Odalar</span>
          <input className={inputClass} maxLength={200} placeholder="Bahçe katı odaları" value={rooms} onChange={e => setRooms(e.target.value)} data-testid="pet-rooms" /></label>
      </div>
      <div className="flex justify-end"><Button icon="save" onClick={save} disabled={saving}>{saving ? 'Kaydediliyor' : 'Kaydet'}</Button></div>
    </Section></div>
  );
}

export function CarPetRuleForm({ organizationId }: { organizationId: string }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  // s2-3: the toast alone was missed on the car page; the result stays next to the button until the text changes
  const [saved, setSaved] = useState<'ok' | 'fail' | null>(null);
  useEffect(() => {
    let alive = true;
    petRulesApi.carPartner(organizationId).then(r => { if (alive) setText(r ?? ''); }).catch(() => { /* empty */ });
    return () => { alive = false; };
  }, [organizationId]);
  async function save() {
    if (saving) return;
    setSaving(true);
    setSaved(null);
    try { await petRulesApi.saveCar(organizationId, text.trim()); setSaved('ok'); toast.success('Evcil hayvan kuralı kaydedildi'); }
    catch { setSaved('fail'); toast.error('Kaydedilemedi'); }
    finally { setSaving(false); }
  }
  return (
    <Section title="Evcil hayvan kuralı" bodyClassName="space-y-3">
      <p className="text-xs text-on-surface-variant">Müşteri aracı kiralamadan önce görür. Boşsa hiçbir şey yazmaz. {GUIDE_DOG}</p>
      <textarea className={inputClass} rows={2} maxLength={300} placeholder="Taşıma kabında kabul edilir, temizlik ücreti 500 TL"
        value={text} onChange={e => { setText(e.target.value); setSaved(null); }} data-testid="car-pet-rule" />
      <div className="flex items-center justify-end gap-3">
        <span role="status" className={`text-sm ${saved === 'fail' ? 'text-error' : 'text-on-surface-variant'}`} data-testid="car-pet-rule-saved">
          {saved === 'ok' ? 'Kaydedildi' : saved === 'fail' ? 'Kaydedilemedi, tekrar deneyin' : ''}
        </span>
        <Button icon="save" onClick={save} disabled={saving}>{saving ? 'Kaydediliyor' : 'Kaydet'}</Button></div>
    </Section>
  );
}
