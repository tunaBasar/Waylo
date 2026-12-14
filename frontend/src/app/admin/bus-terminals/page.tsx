'use client';

/** Admin: bus terminals (duraklar) shared by all companies. */
import { useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, Section, StatusChip, inputClass } from '@/components/panel';
import { useAuth } from '@/lib/auth';
import { adminBusApi, type Terminal } from '@/lib/bus';

export default function AdminBusTerminalsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [terminals, setTerminals] = useState<Terminal[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [city, setCity] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    adminBusApi.terminals().then(res => setTerminals(res.data ?? [])).catch(() => setError('Duraklar yüklenemedi.'))
      .finally(() => setLoaded(true));
  }, [isAdmin]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!city.trim() || !name.trim() || saving) return;
    setSaving(true); setError('');
    try {
      const res = await adminBusApi.createTerminal(city.trim(), name.trim());
      setTerminals(t => [...t, res.data].sort((a, b) => (a.city + a.name).localeCompare(b.city + b.name, 'tr')));
      setCity(''); setName('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Eklenemedi.'); }
    finally { setSaving(false); }
  }

  if (!isAdmin) return <p className="text-center py-12 text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>;
  return (
    <div className="space-y-space-md">
      <PageHeader title="Otobüs Durakları" />
      <Section id="terminal-add" title="Durak ekle">
        <form onSubmit={add} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[10rem] flex-1 sm:flex-none">
            <Field label="Şehir">
              <input value={city} onChange={e => setCity(e.target.value)} placeholder="Şehir" maxLength={100} className={inputClass} />
            </Field>
          </div>
          <div className="min-w-[14rem] flex-1">
            <Field label="Durak adı">
              <input value={name} onChange={e => setName(e.target.value)} placeholder="Durak adı (örn. Esenler Otogarı)" maxLength={150} className={inputClass} />
            </Field>
          </div>
          <Button type="submit" icon="add" disabled={saving || !city.trim() || !name.trim()}>Ekle</Button>
        </form>
      </Section>
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {!loaded ? <LoadingRows /> : (
        <DataTable<Terminal>
          caption="Otobüs durakları"
          rows={terminals}
          rowKey={t => String(t.id)}
          empty={<EmptyState bare icon="signpost" title="Henüz durak yok." />}
          columns={[
            { key: 'name', header: 'Durak', primary: true, cell: t => t.name },
            { key: 'city', header: 'Şehir', cell: t => t.city },
            { key: 'active', header: 'Durum', cell: t => (t.active ? <StatusChip tone="success">Aktif</StatusChip> : <StatusChip tone="neutral">Pasif</StatusChip>) },
          ]}
        />
      )}
    </div>
  );
}
