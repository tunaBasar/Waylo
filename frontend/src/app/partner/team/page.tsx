'use client';

import { useEffect, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import { ROLE_LABEL, partnerErrorMessage, sectionErrorMessage, partnerApi, teamInviteErrorMessage, type PartnerRole, type TeamMember } from '@/lib/partner';
import { formatDate } from '@/lib/utils';
import { canRevokeGrant, grantableRolesFor, hotelsForGrant } from '@/lib/partner-permissions';
import { STAFF_ROLE, STAFF_ROLE_TEXT, isOrgOwner, type StaffBusiness } from '@/lib/business-staff';
import { grantNotice } from '@/lib/team-grant';
import { useSingleFlight } from '@/lib/use-single-flight';
import { Button, Card, DataTable, EmptyState, Field, inputClass, LoadingRows, PageHeader, StatusChip } from '@/components/partner/ui';
import { firstProblem } from '@/lib/form-gate';

export default function PartnerTeamPage() {
  const { membership, organizationId, hotels, hotelId, isCarRentalOrg, isBusOrg, isTourOrg, businessType, loading: workspaceLoading } = usePartner();
  // BUSINESS-STAFF-CONTRACT (D128): car rental, bus and agency invite only "Çalışan", on the whole business, owner only
  const staffOnly = isCarRentalOrg || isBusOrg || isTourOrg;
  const flight = useSingleFlight();
  const [reloads, setReloads] = useState(0);
  const key = `${organizationId}|${reloads}`;
  const [result, setResult] = useState<{ key: string; members: TeamMember[]; error: string | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<PartnerRole>('HOTEL_STAFF');
  const [inviteHotel, setInviteHotel] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    partnerApi.members(organizationId)
      .then(res => { if (alive) setResult({ key, members: res.data ?? [], error: null }); })
      .catch(e => { if (alive) setResult({ key, members: [], error: sectionErrorMessage(e, membership?.roles, 'Ekip yüklenemedi') }); });
    return () => { alive = false; };
  }, [organizationId, key, membership?.roles]);

  const load = async () => setReloads(n => n + 1);
  const loading = result?.key !== key && !result;
  const members = result?.members ?? [];
  const error = result?.error ?? null;

  const grantHotels = hotelsForGrant(membership, hotels);
  const canInvite = staffOnly ? isOrgOwner(membership) : grantHotels.length > 0;
  const targetHotel = grantHotels.find(h => h.id === inviteHotel)?.id
    ?? grantHotels.find(h => h.id === hotelId)?.id ?? grantHotels[0]?.id ?? '';
  const roleOptions = (staffOnly ? [STAFF_ROLE] : grantableRolesFor(membership, targetHotel)) as PartnerRole[];
  const effectiveRole = roleOptions.includes(role) ? role : (roleOptions[0] ?? role);
  const hotelName = (m: TeamMember) => m.scopeType === 'ORGANIZATION' ? 'Tüm işletme'
    : hotels.find(h => h.id === m.scopeId)?.name ?? 'Diğer otel';

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || (!staffOnly && !targetHotel)) return;
    await flight(`team-invite:${organizationId}`, async () => {
      setBusy(true);
      setNotice(null);
      try {
        await partnerApi.grantRole(organizationId, staffOnly
          ? { email: email.trim(), role: 'ORGANIZATION_STAFF' }
          : { email: email.trim(), role: effectiveRole, hotelId: targetHotel });
        setEmail('');
        setNotice(grantNotice(ROLE_LABEL[effectiveRole], staffOnly ? null : grantHotels.find(h => h.id === targetHotel)?.name ?? null,
          members.filter(m => m.email.toLowerCase() === email.trim().toLowerCase() && (staffOnly || m.scopeId === targetHotel)).map(m => ROLE_LABEL[m.role])));
        await load();
      } catch (err) {
        setNotice(teamInviteErrorMessage(err));
      } finally {
        setBusy(false);
      }
    });
  }

  async function remove(m: TeamMember) {
    if (!organizationId || !window.confirm(`${m.email} için ${ROLE_LABEL[m.role]} rolü kaldırılsın mı?`)) return;
    await flight(`team-remove:${m.grantId}`, async () => {
      setBusy(true);
      setNotice(null);
      try {
        await partnerApi.revokeRole(organizationId, m.grantId);
        setNotice('Rol kaldırıldı');
        await load();
      } catch (err) {
        setNotice(partnerErrorMessage(err, 'Rol kaldırılamadı'));
      } finally {
        setBusy(false);
      }
    });
  }

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Ekip" subtitle="İşletmenize erişimi olan kişiler" />
      {notice && <div className="rounded-xl bg-surface-container px-4 py-3 text-sm" role="status">{notice}</div>}

      {canInvite && (
        <Card className="p-4">
          <form onSubmit={invite} className="grid gap-3 sm:grid-cols-4 items-end">
            <Field label="E-posta">
              <input type="email" required className={inputClass} value={email} onChange={e => setEmail(e.target.value)} />
            </Field>
            <Field label="Rol">
              <select className={inputClass} value={effectiveRole} onChange={e => setRole(e.target.value as PartnerRole)}>
                {roleOptions.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </Field>
            {!staffOnly && (
              <Field label="Otel">
                <select className={inputClass} value={targetHotel} onChange={e => setInviteHotel(e.target.value)}>
                  {grantHotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
              </Field>
            )}
            <Button type="submit" disabled={busy} blocked={firstProblem([[email.trim(), 'E-posta adresini yazın.'], [staffOnly || targetHotel, 'Otel seçin.']])}>Rol ver</Button>
          </form>
          {staffOnly && businessType && businessType in STAFF_ROLE_TEXT && (
            <p className="mt-2 text-sm text-on-surface" data-testid="staff-role-text">{STAFF_ROLE_TEXT[businessType as StaffBusiness]}</p>
          )}
          <p className="mt-2 text-xs text-on-surface-variant">Kişinin önce Waylo&apos;ya kayıt olması gerekir. Yetkiyi kaldırdığınızda hemen geçerli olur.</p>
        </Card>
      )}

      {members.length === 0 ? (
        <EmptyState icon="group" title="Ekip üyesi yok" description="Bu işletmede henüz rol atanmış kimse yok." />
      ) : (
        <DataTable<TeamMember>
          caption="Ekip üyeleri"
          rows={members}
          rowKey={m => m.grantId}
          columns={[
            { key: 'name', header: 'Kişi', primary: true, cell: m => m.name || m.email },
            { key: 'email', header: 'E-posta', cell: m => <span className="break-all text-on-surface-variant">{m.email}</span> },
            { key: 'role', header: 'Rol', cell: m => <StatusChip tone="info" icon="badge">{ROLE_LABEL[m.role]}</StatusChip> },
            ...(staffOnly ? [] : [{ key: 'hotel', header: 'Otel', cell: (m: TeamMember) => hotelName(m) }]),
            { key: 'since', header: 'Tarih', cell: m => <span className="num">{formatDate(m.createdAt)}</span> },
          ]}
          actions={m => canRevokeGrant(membership, m)
            ? <Button variant="danger" disabled={busy} onClick={() => void remove(m)}>Yetkiyi kaldır</Button>
            : null}
        />
      )}
    </div>
  );
}