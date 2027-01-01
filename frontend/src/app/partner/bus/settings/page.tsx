'use client';

/** Partner bus settings (BUS-COMPLIANCE-CONTRACT.md section 4): the company's own seat rule. */
import { useEffect, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import { busErrorMessage, partnerBusApi, seatRuleText } from '@/lib/bus';
import { useToast } from '@/components/Toast';
import { Button, EmptyState, LoadingRows, PageHeader, Section, inputClass } from '@/components/partner/ui';

export default function BusSettingsPage() {
  const { organizationId, loading: workspaceLoading } = usePartner();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [allowMixed, setAllowMixed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [address, setAddress] = useState('');
  const [savedAddress, setSavedAddress] = useState('');
  const [pet, setPet] = useState('');
  const [savedPet, setSavedPet] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    partnerBusApi.settings(organizationId)
      .then(r => {
        if (!alive) return;
        setAllowMixed(r.data.allowMixedGenderNeighbours); setSaved(r.data.allowMixedGenderNeighbours);
        setAddress(r.data.address ?? ''); setSavedAddress(r.data.address ?? '');
        setPet(r.data.petRule ?? ''); setSavedPet(r.data.petRule ?? '');
        setError(null);
      })
      .catch(e => { if (alive) setError(busErrorMessage(e, 'Yüklenemedi')); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [organizationId]);

  async function save() {
    if (!organizationId || saving) return;
    setSaving(true);
    try {
      const r = await partnerBusApi.saveSettings(organizationId, { allowMixedGenderNeighbours: allowMixed, address: address.trim(), petRule: pet.trim() });
      setSaved(r.data.allowMixedGenderNeighbours);
      setAddress(r.data.address ?? ''); setSavedAddress(r.data.address ?? '');
      setPet(r.data.petRule ?? ''); setSavedPet(r.data.petRule ?? '');
      toast.success('Ayarlar kaydedildi');
    } catch (e) {
      toast.error(busErrorMessage(e, 'Kaydedilemedi'));
    } finally { setSaving(false); }
  }

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;
  return (
    <div className="space-y-space-lg">
      <PageHeader title="Satış ayarları" subtitle="Firmanızın bilet satış kuralları, müşteriye firma kuralı olarak gösterilir" />
      <Section title="Koltuk ve e-bilet" bodyClassName="space-y-4">
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-on-surface">
          <input type="checkbox" className="mt-0.5 h-5 w-5 accent-primary" checked={allowMixed} onChange={e => setAllowMixed(e.target.checked)} />
          <span>
            Yan yana farklı cinsiyet satışına izin ver
            <span className="block text-xs text-on-surface-variant">
              Kapalıyken ikili koltukta yanı dolu olan koltuk yalnız aynı cinsiyetten yolcuya satılır. Aynı biletlemedeki
              yolcular her durumda yan yana oturabilir.
            </span>
          </span>
        </label>
        <p className="text-xs text-on-surface-variant">Müşterinin göreceği metin: {seatRuleText(allowMixed)}</p>
        <label className="block space-y-1 text-sm text-on-surface">
          <span className="block text-xs font-medium text-on-surface-variant">Firma adresi</span>
          <span className="block text-xs text-on-surface-variant">
            Müşterinin e-biletinde taşıyıcı firma adresi olarak yazar. Boş bırakırsanız e-biletten kalkar.
          </span>
          <textarea className={inputClass} rows={3} maxLength={500}
            value={address} onChange={e => setAddress(e.target.value)} data-testid="bus-carrier-address" />
        </label>
        <label className="block space-y-1 text-sm text-on-surface">
          <span className="block text-xs font-medium text-on-surface-variant">Evcil hayvan kuralı</span>
          <span className="block text-xs text-on-surface-variant">
            Müşteri bilet almadan önce görür (ör. &quot;Küçük hayvan kafeste kabul edilir, ücretsiz&quot;). Boşsa hiçbir şey yazmaz.
            Rehber köpek evcil hayvan sayılmaz, her zaman ücretsiz kabul edilir.
          </span>
          <textarea className={inputClass} rows={2} maxLength={300}
            value={pet} onChange={e => setPet(e.target.value)} data-testid="bus-pet-rule" />
        </label>
        <div className="flex justify-end border-t border-outline-variant pt-4">
          <Button icon="save" onClick={save} disabled={saving || (allowMixed === saved && address.trim() === savedAddress && pet.trim() === savedPet)}>{saving ? 'Kaydediliyor' : 'Kaydet'}</Button>
        </div>
      </Section>
    </div>
  );
}
