'use client';

import { codeHint, normalizeCode } from '@/lib/code';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { friendlyFieldError } from '@/lib/panel-errors';
import { usePartner } from '@/lib/partner-context';
import { isVersionConflict, partnerApi, partnerErrorMessage, sectionErrorMessage, type RoomType } from '@/lib/partner';
import { Button, DataTable, EmptyState, Field, LoadingRows, NeedsHotel, PageHeader, Section, StatusChip, inputClass } from '@/components/partner/ui';

function RoomTypeForm({
  roomType,
  hotelId,
  onDone,
}: {
  roomType?: RoomType | null;
  hotelId: string;
  onDone: (saved: boolean) => void;
}) {
  const toast = useToast();
  const isEdit = !!roomType;

  const [rawCode, setRawCode] = useState(roomType?.code ?? '');
  const code = normalizeCode(rawCode);
  const [name, setName] = useState(roomType?.name ?? '');
  // Number fields are kept as strings so the user can clear and retype them.
  const [maxAdults, setMaxAdults] = useState(String(roomType?.maxAdults ?? 2));
  const [maxChildren, setMaxChildren] = useState(String(roomType?.maxChildren ?? 0));
  const [maxOccupancy, setMaxOccupancy] = useState(String(roomType?.maxOccupancy ?? 2));
  const [sizeSqm, setSizeSqm] = useState(roomType?.sizeSqm != null ? String(roomType.sizeSqm) : '');
  const [description, setDescription] = useState(roomType?.description ?? '');
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  function upper(e: React.ChangeEvent<HTMLInputElement>) {
    setRawCode(e.target.value.toUpperCase());
  }

  const digits = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) =>
    set(e.target.value.replace(/\D/g, ''));

  const inRange = (raw: string, min: number, max: number) =>
    raw !== '' && Number(raw) >= min && Number(raw) <= max;

  const adults = Number(maxAdults);
  const children = Number(maxChildren);
  const occupancy = Number(maxOccupancy);

  const codeValid = /^[A-Z0-9_]{2,30}$/.test(code);
  const nameValid = name.trim().length > 0;
  const adultsValid = inRange(maxAdults, 1, 20);
  const childrenValid = inRange(maxChildren, 0, 10);
  const occupancyRangeValid = inRange(maxOccupancy, 1, 30);
  const sizeValid = sizeSqm === '' ? !(isEdit && roomType?.sizeSqm != null) : inRange(sizeSqm, 1, 2000);
  const occValid = occupancy >= adults && occupancy <= adults + children;

  const codeRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const adultsRef = useRef<HTMLInputElement>(null);
  const childrenRef = useRef<HTMLInputElement>(null);
  const occupancyRef = useRef<HTMLInputElement>(null);
  const sizeRef = useRef<HTMLInputElement>(null);
  const [formError, setFormError] = useState('');

  /** First wrong field in form order with the sentence that says which number is wrong (contract 4.8). */
  function firstProblem(): { ref: React.RefObject<HTMLInputElement | null>; text: string } | null {
    if (!codeValid) return { ref: codeRef, text: 'Kod: A-Z, 0-9 ve _ kullanın (2-30 karakter).' };
    if (!nameValid) return { ref: nameRef, text: 'Oda adı gerekli.' };
    if (!adultsValid) return { ref: adultsRef, text: 'Yetişkin sayısı 1 ile 20 arasında olmalı.' };
    if (!childrenValid) return { ref: childrenRef, text: 'Çocuk sayısı 0 ile 10 arasında olmalı.' };
    if (!occupancyRangeValid) return { ref: occupancyRef, text: 'Maksimum kapasite 1 ile 30 arasında olmalı.' };
    if (!occValid) {
      return occupancy < adults
        ? { ref: occupancyRef, text: `Maksimum kapasite en az ${adults} olmalı (yetişkin sayısı kadar).` }
        : { ref: occupancyRef, text: `Maksimum kapasite en fazla ${adults + children} olabilir (yetişkin ve çocuk toplamı).` };
    }
    if (!sizeValid) return { ref: sizeRef, text: sizeSqm === '' ? 'Kaydedilmiş boyut boş bırakılamaz.' : 'Boyut 1 ile 2000 m2 arasında olmalı.' };
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    const problem = firstProblem();
    if (problem) {
      setFormError(problem.text);
      problem.ref.current?.focus();
      return;
    }
    setFormError('');
    inFlight.current = true;
    setSaving(true);
    try {
      if (isEdit && roomType) {
        await partnerApi.updateRoomType(hotelId, roomType.id, {
          name: name.trim(),
          // PATCH ignores null; an empty string clears the description.
          description: description.trim(),
          maxAdults: adults,
          maxChildren: children,
          maxOccupancy: occupancy,
          // sizeSqm cannot be cleared via PATCH (backend treats null as unchanged); omit when empty.
          ...(sizeSqm !== '' ? { sizeSqm: Number(sizeSqm) } : {}),
          expectedVersion: roomType.version,
        });
        toast.success('Oda tipi güncellendi');
      } else {
        await partnerApi.createRoomType(hotelId, {
          code,
          name: name.trim(),
          description: description.trim() || null,
          maxAdults: adults,
          maxChildren: children,
          maxOccupancy: occupancy,
          sizeSqm: sizeSqm === '' ? null : Number(sizeSqm),
        });
        toast.success('Oda tipi oluşturuldu');
      }
      onDone(true);
    } catch (err) {
      const text = partnerErrorMessage(err, isEdit ? 'Güncellenemedi' : 'Oluşturulamadı');
      const friendly = friendlyFieldError(text);
      setFormError(friendly);
      toast.error(friendly);
      // On a version conflict the form holds stale data: close it and show the fresh list.
      if (isEdit && isVersionConflict(err)) onDone(true);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Section title={isEdit ? 'Oda tipini düzenle' : 'Yeni oda tipi'}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Kod"
          error={codeValid ? undefined : code.length > 0 ? 'Geçerli kod: A-Z, 0-9, _ (2-30 karakter)' : undefined}
          hint={isEdit ? undefined : (codeHint(rawCode) ?? 'Sadece harf ve rakam (ve _)')}
        >
          <input
            ref={codeRef}
            className={inputClass}
            value={rawCode}
            onChange={upper}
            maxLength={30}
            disabled={isEdit}
            autoFocus={!isEdit}
            readOnly={isEdit}
          />
        </Field>

        <Field
          label="Oda adı"
          error={nameValid ? undefined : 'Oda adı gerekli'}
        >
          <input
            ref={nameRef}
            className={inputClass}
            value={name}
            onChange={e => setName(e.target.value)}
            maxLength={120}
            autoFocus={isEdit}
          />
        </Field>

        <Field label="Yetişkin" error={adultsValid ? undefined : '1-20 arası'}>
          <input ref={adultsRef} className={inputClass} inputMode="numeric" value={maxAdults} onChange={digits(setMaxAdults)} />
        </Field>

        <Field label="Çocuk" error={childrenValid ? undefined : '0-10 arası'}>
          <input ref={childrenRef} className={inputClass} inputMode="numeric" value={maxChildren} onChange={digits(setMaxChildren)} />
        </Field>

        <Field
          label="Maksimum kapasite"
          error={!occupancyRangeValid ? '1-30 arası'
            : occValid ? undefined : 'Kapasite, yetişkin sayısı ile yetişkin+çocuk toplamı arasında olmalı'}
        >
          <input ref={occupancyRef} className={inputClass} inputMode="numeric" value={maxOccupancy} onChange={digits(setMaxOccupancy)} />
        </Field>

        <Field label="Boyut (m2)" hint={isEdit && roomType?.sizeSqm != null ? 'İsteğe bağlı, kaydedilmiş değer silinemez' : 'İsteğe bağlı'}
          error={sizeValid ? undefined : sizeSqm === '' ? 'Kaydedilmiş boyut boş bırakılamaz' : '1-2000 arası'}>
          <input ref={sizeRef} className={inputClass} inputMode="numeric" value={sizeSqm} onChange={digits(setSizeSqm)} placeholder="Örnek: 28" />
        </Field>

        <div className="sm:col-span-2">
          <Field label="Açıklama" hint="İsteğe bağlı">
            <textarea
              className={inputClass}
              rows={3}
              value={description}
              onChange={e => setDescription(e.target.value)}
              maxLength={2000}
            />
          </Field>
        </div>

        <div className="sm:col-span-2 flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-4">
          {formError && <p role="alert" className="mr-auto text-sm text-error">{formError}</p>}
          <Button type="button" variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
          <Button type="submit" icon="check" disabled={saving}>
            {saving ? 'Kaydediliyor' : isEdit ? 'Güncelle' : 'Oluştur'}
          </Button>
        </div>
      </form>
    </Section>
  );
}

function StatusToggle({ roomType, hotelId, onUpdated }: {
  roomType: RoomType;
  hotelId: string;
  onUpdated: () => void;
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  async function toggle() {
    const nextStatus = roomType.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    if (inFlight.current || saving) return;
    inFlight.current = true;
    setSaving(true);
    try {
      await partnerApi.updateRoomType(hotelId, roomType.id, {
        status: nextStatus,
        expectedVersion: roomType.version,
      });
      toast.success(nextStatus === 'ACTIVE' ? 'Oda tipi aktif edildi' : 'Oda tipi pasif yapıldı');
      onUpdated();
    } catch (err) {
      toast.error(partnerErrorMessage(err, 'Durum güncellenemedi'));
      onUpdated();
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Button
      variant="ghost"
      onClick={toggle}
      disabled={saving}
    >
      {roomType.status === 'ACTIVE' ? 'Pasif yap' : 'Aktif yap'}
    </Button>
  );
}

export default function RoomTypesPage() {
  const { membership, hotelId, loading: workspaceLoading } = usePartner();
  const [items, setItems] = useState<RoomType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ err: unknown } | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<RoomType | null>(null);

  const load = useCallback(async (id: string) => {
    try {
      const res = await partnerApi.roomTypes(id, true);
      setItems(res.data ?? []);
      setError(null);
    } catch (e) {
      setError({ err: e });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!hotelId) return;
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(hotelId); });
    return () => { cancelled = true; };
  }, [hotelId, load]);

  if (workspaceLoading) return <LoadingRows />;
  if (!hotelId) return <div className="space-y-space-lg"><PageHeader title="Oda tipleri" subtitle="Seçili otelin satılan oda tipleri" /><NeedsHotel /></div>;
  if (loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={sectionErrorMessage(error.err, membership?.roles, 'Yüklenemedi')} />;

  return (
    <div className="space-y-space-lg">
      <PageHeader
        title="Oda tipleri"
        subtitle="Seçili otelin satılan oda tipleri"
        actions={!showForm && !editing && (
          <Button icon="add" onClick={() => setShowForm(true)}>Yeni oda tipi</Button>
        )}
      />

      {showForm && (
        <RoomTypeForm
          hotelId={hotelId}
          onDone={saved => {
            setShowForm(false);
            if (saved) void load(hotelId);
          }}
        />
      )}

      {editing && (
        <RoomTypeForm
          key={editing.id}
          roomType={editing}
          hotelId={hotelId}
          onDone={saved => {
            setEditing(null);
            if (saved) void load(hotelId);
          }}
        />
      )}

      {items.length === 0 ? (
        !showForm && !editing && (
          <EmptyState
            icon="bed"
            title="Bu otelde oda tipi yok"
            description="Satış yapabilmek için önce oda tiplerini tanımlayın."
            action={<Button icon="add" onClick={() => setShowForm(true)}>Oda tipi ekle</Button>}
          />
        )
      ) : (
        <DataTable<RoomType>
          caption="Oda tipleri"
          rows={items}
          rowKey={rt => rt.id}
          columns={[
            {
              key: 'name', header: 'Oda tipi', primary: true,
              cell: rt => (
                <div className="min-w-0">
                  <p className="font-semibold text-on-surface">{rt.name}</p>
                  <p className="text-xs font-normal text-on-surface-variant">{rt.code}</p>
                  {rt.description && <p className="mt-1 line-clamp-2 max-w-md text-xs font-normal text-on-surface-variant">{rt.description}</p>}
                </div>
              ),
            },
            {
              key: 'capacity', header: 'Kapasite',
              cell: rt => <span className="text-sm">{`${rt.maxAdults} yetişkin, ${rt.maxChildren} çocuk, en fazla ${rt.maxOccupancy} kişi`}</span>,
            },
            { key: 'size', header: 'Boyut', numeric: true, cell: rt => rt.sizeSqm != null ? <span className="num">{rt.sizeSqm} m2</span> : '-' },
            {
              key: 'status', header: 'Durum',
              cell: rt => <StatusChip tone={rt.status === 'ACTIVE' ? 'success' : 'neutral'}>{rt.status === 'ACTIVE' ? 'Aktif' : 'Pasif'}</StatusChip>,
            },
          ]}
          actions={rt => (
            <>
              <Button variant="secondary" onClick={() => { setShowForm(false); setEditing(rt); }}>Düzenle</Button>
              <StatusToggle roomType={rt} hotelId={hotelId} onUpdated={() => void load(hotelId)} />
            </>
          )}
        />
      )}
    </div>
  );
}
