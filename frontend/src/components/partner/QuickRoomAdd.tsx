'use client';

/**
 * D137 "Oda ekle": name, how many, people, price of a night, breakfast, free cancellation. One request writes the room,
 * its price option and the next 365 days; the codes are made by the server ("Gelişmiş" may set them).
 */
import { useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Section, inputClass } from '@/components/partner/ui';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import { partnerErrorMessage } from '@/lib/partner';
import { QUICK_ROOM_EMPTY, quickRoomApi, quickRoomBody, quickRoomErrors, quickRoomSummary, type QuickRoomField, type QuickRoomForm } from '@/lib/quick-room';
import { cn } from '@/lib/utils';

export function QuickRoomAdd({ hotelId, onDone }: { hotelId: string; onDone: (saved: boolean) => void }) {
  const toast = useToast();
  const [f, setF] = useState<QuickRoomForm>(QUICK_ROOM_EMPTY);
  const [shown, setShown] = useState<Partial<Record<QuickRoomField, string>>>({});
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const { error, attempt, setError } = useFormError();
  const set = <K extends keyof QuickRoomForm>(k: K, v: QuickRoomForm[K]) => setF(x => ({ ...x, [k]: v }));
  const digits = (k: QuickRoomField) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value.replace(/\D/g, ''));
  const summary = quickRoomSummary(f);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (running.current) return;
    const errs = quickRoomErrors(f);
    setShown(errs);
    if (Object.keys(errs).length) { setError('Lütfen işaretli alanları düzeltin.'); return; }
    running.current = true;
    setBusy(true);
    try {
      await quickRoomApi.create(hotelId, quickRoomBody(f));
      toast.success('Oda eklendi, önümüzdeki 365 gün satışa açık.');
      setError(null);
      onDone(true);
    } catch (e) {
      setError(partnerErrorMessage(e, 'Oda eklenemedi, hiçbir şey kaydedilmedi'));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const field = (k: QuickRoomField, label: string, input: React.ReactNode, hint?: string) => (
    <label className="space-y-1 block">
      <span className="text-sm font-medium text-on-surface">{label}</span>
      {input}
      {hint && !shown[k] && <span className="block text-xs text-on-surface-variant">{hint}</span>}
      {shown[k] && <span id={`qr-${k}-err`} className="block text-xs text-error">{shown[k]}</span>}
    </label>
  );
  const cls = cn(inputClass, 'min-h-11 text-base');

  return (
    <Section title="Oda ekle" description="Bir kere yazın: oda, fiyatı ve önümüzdeki 365 günün takvimi birlikte kaydedilir.">
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2" data-testid="quick-room">
        {field('name', 'Odanın adı', <input className={cls} value={f.name} maxLength={120} onChange={e => set('name', e.target.value)}
          {...fieldErrorProps('qr-name-err', shown.name)} />, 'Örneğin "Deniz manzaralı oda".')}
        {field('rooms', 'Bu odadan kaç tane var', <input className={cls} inputMode="numeric" value={f.rooms} onChange={digits('rooms')}
          {...fieldErrorProps('qr-rooms-err', shown.rooms)} />, 'Her gün satışa açık oda sayısı olur, takvimden günü gününe değiştirebilirsiniz.')}
        {field('persons', 'Kaç kişi kalır', <input className={cls} inputMode="numeric" value={f.persons} onChange={digits('persons')}
          {...fieldErrorProps('qr-persons-err', shown.persons)} />)}
        {field('nightPrice', 'Bir gecenin fiyatı', <input className={cls} inputMode="decimal" value={f.nightPrice} placeholder="1500"
          onChange={e => set('nightPrice', e.target.value)} {...fieldErrorProps('qr-nightPrice-err', shown.nightPrice)} />, 'Bu kadar kişi için, bütün günlere aynı fiyat. Sonra takvimden değiştirebilirsiniz.')}
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium text-on-surface">Kahvaltı</legend>
          <div className="flex flex-wrap gap-2">
            {([[true, 'Kahvaltı dahil'], [false, 'Yemek yok']] as const).map(([v, label]) => (
              <button key={label} type="button" aria-pressed={f.breakfast === v} onClick={() => set('breakfast', v)}
                className={cn('min-h-11 rounded-full border px-4 text-sm font-medium', f.breakfast === v ? 'border-primary bg-primary-container text-on-primary-container' : 'border-outline-variant hover:bg-surface-container-low active:bg-surface-container')}>
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        {field('freeDays', 'Ücretsiz iptal, girişten kaç gün öncesine kadar', <input className={cls} inputMode="numeric" value={f.freeDays}
          onChange={digits('freeDays')} {...fieldErrorProps('qr-freeDays-err', shown.freeDays)} />, 'Boş bırakırsanız iptalde para iade edilmez. 0: giriş gününe kadar ücretsiz.')}
        <details className="sm:col-span-2 rounded-lg border border-outline-variant p-3">
          <summary className="min-h-11 cursor-pointer text-sm font-medium text-on-surface">Gelişmiş</summary>
          <p className="mt-1 text-xs text-on-surface-variant">Kısa kodları Waylo addan kendisi yapar. Kendi kodunuzu kullanmak isterseniz yazın.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {field('roomCode', 'Oda kodu', <input className={cls} value={f.roomCode} maxLength={30} onChange={e => set('roomCode', e.target.value.toUpperCase())}
              {...fieldErrorProps('qr-roomCode-err', shown.roomCode)} />)}
            {field('planCode', 'Fiyat seçeneği kodu', <input className={cls} value={f.planCode} maxLength={30} onChange={e => set('planCode', e.target.value.toUpperCase())}
              {...fieldErrorProps('qr-planCode-err', shown.planCode)} />)}
          </div>
        </details>
        <div className="sm:col-span-2 space-y-2">
          {summary && <p className="text-sm text-on-surface" data-testid="quick-room-summary">{summary}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" icon="save" className="min-h-11" disabled={busy}>{busy ? 'Kaydediliyor' : 'Odayı kaydet'}</Button>
            <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => onDone(false)}>Vazgeç</Button>
          </div>
          <FormError message={error} attempt={attempt} className="text-sm text-error" />
        </div>
      </form>
    </Section>
  );
}
