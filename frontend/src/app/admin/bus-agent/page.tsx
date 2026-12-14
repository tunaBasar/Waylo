'use client';

/** Admin: Waylo's own agent identity printed on bus tickets (BUS-COMPLIANCE-CONTRACT.md section 1). */
import { useEffect, useState } from 'react';
import { Button, PageHeader, Section, inputClass } from '@/components/panel';
import { useAuth } from '@/lib/auth';
import {
  adminBusApi, AGENT_PROFILE_FIELDS, AGENT_PROFILE_MISSING_WARNING, busErrorMessage, formatTripTime, validateAgentProfile,
  type AgentProfile, type AgentProfileInput,
} from '@/lib/bus';

const EMPTY: AgentProfileInput = {
  tradeName: '', address: '', authorizationNumber: '', taxOffice: '', taxNumber: '', mersisNumber: '', phone: '', email: '',
};

function toInput(p: AgentProfile): AgentProfileInput {
  const out = { ...EMPTY };
  for (const f of AGENT_PROFILE_FIELDS) out[f.key] = p[f.key] ?? '';
  return out;
}

export default function AdminBusAgentPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [profile, setProfile] = useState<AgentProfile | null>(null);
  const [form, setForm] = useState<AgentProfileInput>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof AgentProfileInput, string>>>({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    adminBusApi.agentProfile()
      .then(res => { setProfile(res.data); setForm(toInput(res.data)); })
      .catch(() => setError('Acente bilgileri yüklenemedi.'));
  }, [isAdmin]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const v = validateAgentProfile(form);
    setErrors(v);
    setSaved(false);
    if (Object.keys(v).length > 0) return;
    setSaving(true); setError('');
    try {
      const res = await adminBusApi.saveAgentProfile(form);
      setProfile(res.data);
      setForm(toInput(res.data));
      setSaved(true);
    } catch (err) {
      setError(busErrorMessage(err, 'Kaydedilemedi.'));
    } finally { setSaving(false); }
  }

  if (!isAdmin) return <p className="text-center py-12 text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>;
  return (
    <div className="space-y-space-md max-w-3xl">
      <PageHeader title="Acente bilgileri"
        subtitle={<>Waylo&apos;nun yolcu taşıma acentesi kimliği. Otobüs biletlerinde ve ödeme öncesi bilgilendirmede gösterilir.</>} />
      {profile && !profile.complete && (
        <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{AGENT_PROFILE_MISSING_WARNING}</p>
      )}
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {saved && <p role="status" className="rounded-lg bg-success-container px-3 py-2 text-sm text-on-success-container">Kaydedildi.</p>}
      <Section id="agent-profile" title="Acente kimliği">
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        {AGENT_PROFILE_FIELDS.map(f => (
          <label key={f.key} className={f.key === 'address' || f.key === 'tradeName' ? 'block space-y-1 sm:col-span-2' : 'block space-y-1'}>
            <span className="text-xs font-medium text-on-surface-variant">{f.label}{f.hint && <span> ({f.hint})</span>}</span>
            <input value={form[f.key]} maxLength={f.key === 'address' ? 500 : 200}
              onChange={e => setForm(prev => ({ ...prev, [f.key]: e.target.value }))}
              aria-invalid={!!errors[f.key]}
              className={inputClass} />
            {errors[f.key] && <span className="block text-xs text-error">{errors[f.key]}</span>}
          </label>
        ))}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-outline-variant pt-4 sm:col-span-2">
          {profile?.updatedAt && (
            <span className="mr-auto text-xs text-on-surface-variant">Son güncelleme: {formatTripTime(profile.updatedAt)}</span>
          )}
          <Button type="submit" disabled={saving}>
            {saving ? 'Kaydediliyor' : 'Kaydet'}
          </Button>
        </div>
      </form>
      </Section>
    </div>
  );
}
