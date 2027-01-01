'use client';

/**
 * Branches management page for CAR_RENTAL partner orgs.
 *
 * Implements section 3 of CAR-RENTAL-CONTRACT.md:
 * GET/POST /api/partner/organizations/{orgId}/branches
 * PUT /api/partner/organizations/{orgId}/branches/{id}
 */
import { CarPetRuleForm } from '@/components/partner/PartnerPetRule';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { usePartner } from '@/lib/partner-context';
import { partnerCarApi, type Branch, type BranchCreateRequest, type BranchUpdateRequest, branchHoursText, isValidTime, toHhmm } from '@/lib/partner-car';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, Section, StatusChip, inputClass } from '@/components/partner/ui';
import { firstProblem } from '@/lib/form-gate';

function BranchForm({ branch, organizationId, onDone }: {
  branch?: Branch | null;
  organizationId: string;
  onDone: (saved: boolean) => void;
}) {
  const toast = useToast();
  const isEdit = !!branch;

  const [name, setName] = useState(branch?.name ?? '');
  const [city, setCity] = useState(branch?.city ?? '');
  const [address, setAddress] = useState(branch?.address ?? '');
  const [phone, setPhone] = useState(branch?.phone ?? '');
  const [openTime, setOpenTime] = useState(branch?.openTime ? toHhmm(branch.openTime) : '09:00');
  const [closeTime, setCloseTime] = useState(branch?.closeTime ? toHhmm(branch.closeTime) : '18:00');
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  const nameValid = name.trim().length > 0;
  const cityValid = city.trim().length > 0;
  const openValid = isValidTime(openTime);
  const closeValid = isValidTime(closeTime);
  const valid = nameValid && cityValid && openValid && closeValid;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      if (isEdit && branch) {
        const body: BranchUpdateRequest = {
          name: name.trim(),
          city: city.trim(),
          address: address.trim() || undefined,
          phone: phone.trim() || undefined,
          openTime,
          closeTime,
        };
        await partnerCarApi.updateBranch(organizationId, branch.id, body);
        toast.success('Şube güncellendi');
      } else {
        const body: BranchCreateRequest = {
          name: name.trim(),
          city: city.trim(),
          address: address.trim(),
          phone: phone.trim(),
          openTime,
          closeTime,
        };
        await partnerCarApi.createBranch(organizationId, body);
        toast.success('Şube oluşturuldu');
      }
      onDone(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'İşletilemedi');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Section title={isEdit ? 'Şubeyi düzenle' : 'Yeni şube'}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Şube adı" error={!nameValid ? 'Şube adı gerekli' : undefined}>
          <input className={inputClass} value={name} onChange={e => setName(e.target.value)} maxLength={255} autoFocus={!isEdit} readOnly={isEdit} />
        </Field>

        <Field label="Şehir" error={!cityValid ? 'Şehir gerekli' : undefined}>
          <input className={inputClass} value={city} onChange={e => setCity(e.target.value)} maxLength={120} />
        </Field>

        <div className="sm:col-span-2">
          <Field label="Adres">
            <input className={inputClass} value={address} onChange={e => setAddress(e.target.value)} maxLength={500} />
          </Field>
        </div>

        <Field label="Telefon">
          <input className={inputClass} value={phone} onChange={e => setPhone(e.target.value)} maxLength={40} />
        </Field>

        <Field label="Açılış" error={!openValid ? '00:00-23:59 formatında' : undefined}>
          <input className={inputClass} type="time" value={openTime} onChange={e => setOpenTime(e.target.value)} />
        </Field>

        <Field label="Kapanış" error={!closeValid ? '00:00-23:59 formatında' : undefined}>
          <input className={inputClass} type="time" value={closeTime} onChange={e => setCloseTime(e.target.value)} />
        </Field>

        <div className="sm:col-span-2 flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-4">
          <Button type="button" variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
          <Button type="submit" icon="check" disabled={saving} blocked={firstProblem([[nameValid, 'Şube adını yazın.'], [cityValid, 'Şehri yazın.'], [openValid, 'Açılış saatini SS:DD biçiminde girin.'], [closeValid, 'Kapanış saatini SS:DD biçiminde girin.']])}>
            {saving ? 'Kaydediliyor' : isEdit ? 'Güncelle' : 'Oluştur'}
          </Button>
        </div>
      </form>
    </Section>
  );
}

export default function BranchesPage() {
  const { organizationId, loading: workspaceLoading } = usePartner();
  const toast = useToast();
  const [items, setItems] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    partnerCarApi.branches(organizationId)
      .then(res => {
        if (alive) {
          setItems(res.data ?? []);
          setError(null);
        }
      })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Yüklenemedi'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [organizationId]);

  const reload = () => {
    if (!organizationId) return;
    partnerCarApi.branches(organizationId)
      .then(res => { setItems(res.data ?? []); setError(null); })
      .catch(e => { setError(e instanceof Error ? e.message : 'Yüklenemedi'); });
  };

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;

  return (
    <div className="space-y-space-lg">
      <PageHeader
        title="Şubeler"
        subtitle="Araç kiralama şubeleri"
        actions={!showForm && !editing && (
          <Button icon="add" onClick={() => setShowForm(true)}>Yeni şube</Button>
        )}
      />

      {organizationId && <CarPetRuleForm organizationId={organizationId} />}

      {showForm && (
        <BranchForm organizationId={organizationId!} onDone={saved => { setShowForm(false); if (saved) void reload(); }} />
      )}

      {editing && (
        <BranchForm
          key={editing.id}
          branch={editing}
          organizationId={organizationId!}
          onDone={saved => { setEditing(null); if (saved) void reload(); }}
        />
      )}

      {items.length === 0 ? (
        !showForm && !editing && (
          <EmptyState icon="location_on" title="Henüz şube yok"
            description="Araç ekleyebilmek için önce bir şube tanımlayın."
            action={<Button icon="add" onClick={() => setShowForm(true)}>Şube ekle</Button>} />
        )
      ) : (
        <DataTable<Branch>
          caption="Şubeler"
          rows={items}
          rowKey={b => b.id}
          columns={[
            {
              key: 'name', header: 'Şube', primary: true,
              cell: b => (
                <div className="min-w-0">
                  <p className="font-semibold text-on-surface">{b.name}</p>
                  <p className="text-sm font-normal text-on-surface-variant">{b.city}</p>
                </div>
              ),
            },
            {
              key: 'contact', header: 'Adres ve telefon',
              cell: b => (
                <span className="block text-sm text-on-surface-variant">
                  {b.address}
                  {b.phone && <span className="num block">{b.phone}</span>}
                </span>
              ),
            },
            { key: 'hours', header: 'Çalışma saatleri', cell: b => <span className="num text-sm">{branchHoursText(b.openTime, b.closeTime)}</span> },
            { key: 'status', header: 'Durum', cell: b => <StatusChip tone={b.active ? 'success' : 'neutral'}>{b.active ? 'Aktif' : 'Pasif'}</StatusChip> },
          ]}
          actions={b => (
            <>
              <Button variant="secondary" onClick={() => { setShowForm(false); setEditing(b); }}>Düzenle</Button>
              <Button
                variant="ghost"
                onClick={async () => {
                  const next = !b.active;
                  const res = await partnerCarApi.updateBranch(organizationId!, b.id, { active: next });
                  setItems(prev => prev.map(x => x.id === b.id ? res.data : x));
                  toast.success(next ? 'Şube aktif edildi' : 'Şube pasif yapıldı');
                }}
              >
                {b.active ? 'Pasif yap' : 'Aktif yap'}
              </Button>
            </>
          )}
        />
      )}
    </div>
  );
}
