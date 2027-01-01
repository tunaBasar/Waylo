'use client';

/**
 * "Kanal bağlantısı" (D123 4.4): API keys with which a program of your choice reads and writes availability and prices
 * and reads Waylo reservations. The key is shown once; Waylo stores only a fingerprint of it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { usePartner } from '@/lib/partner-context';
import { partnerErrorMessage, sectionErrorMessage } from '@/lib/partner';
import { Button, Card, EmptyState, LoadingRows, PageHeader, StatusPill, inputClass } from '@/components/partner/ui';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import { cn } from '@/lib/utils';
import {
  CHANNEL_PERMISSIONS, keyFormErrors, keyStatus, lastUsedText, permissionsText,
  type ChannelKey, type ChannelPermission,
} from '@/lib/channel-keys';
import { channelKeysApi } from '@/lib/channel-keys-api';
import { ChannelHowTo } from '@/components/partner/ChannelHowTo';

export default function ChannelPage() {
  const toast = useToast();
  const { organizationId, membership, loading } = usePartner();
  const [keys, setKeys] = useState<ChannelKey[]>([]);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [name, setName] = useState('');
  const [perms, setPerms] = useState<ChannelPermission[]>(['AVAILABILITY_READ', 'RATES_READ', 'RESERVATIONS_READ']);
  const [shown, setShown] = useState<{ name?: string; permissions?: string }>({});
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const { error, attempt, setError } = useFormError();

  const load = useCallback(async (orgId: string) => {
    try {
      setKeys((await channelKeysApi.list(orgId)).data ?? []);
      setLoadError(null);
    } catch (e) {
      setLoadError(e);
    }
  }, []);

  useEffect(() => {
    if (!organizationId) return;
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(organizationId); });
    return () => { cancelled = true; };
  }, [organizationId, load]);

  async function create(ev: React.FormEvent) {
    ev.preventDefault();
    if (!organizationId || running.current) return;
    const errs = keyFormErrors(name, perms);
    setShown(errs);
    if (errs.name || errs.permissions) { setError('Lütfen işaretli alanları düzeltin.'); return; }
    running.current = true;
    setBusy(true);
    try {
      const created = (await channelKeysApi.create(organizationId, { name: name.trim(), permissions: perms })).data;
      setSecret(created?.secret ?? null);
      setName('');
      setError(null);
      await load(organizationId);
    } catch (e) {
      setError(partnerErrorMessage(e, 'Anahtar oluşturulamadı'));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function revoke(k: ChannelKey) {
    if (!organizationId || running.current) return;
    if (!window.confirm(`"${k.name}" anahtarını iptal etmek istiyor musunuz? Bu anahtarı kullanan program hemen erişimini kaybeder.`)) return;
    running.current = true;
    setBusy(true);
    try {
      await channelKeysApi.revoke(organizationId, k.id);
      toast.success('Anahtar iptal edildi.');
      await load(organizationId);
    } catch (e) {
      toast.error(partnerErrorMessage(e, 'Anahtar iptal edilemedi'));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function copy() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      toast.success('Anahtar kopyalandı.');
    } catch {
      toast.error('Kopyalanamadı. Anahtarı seçip elle kopyalayın.');
    }
  }

  if (loading) return <LoadingRows />;
  if (!organizationId) return <EmptyState icon="domain" title="İşletme yok" description="Önce bir işletme seçin." />;

  return (
    <div className="space-y-space-md">
      <PageHeader title="Kanal bağlantısı"
        subtitle="Kullandığınız bir otel programı, müsaitliğinizi ve fiyatlarınızı bu anahtarla Waylo'ya yazabilir, Waylo rezervasyonlarınızı okuyabilir. Bir anahtar işletmenizin tüm otellerine erişir. Teknik ayrıntılar programınızı kuran kişi için CHANNEL-API belgesindedir." />
      <ChannelHowTo />

      {secret && (
        <Card className="p-3 space-y-2 border-primary" >
          <h2 className="font-medium text-on-surface">Yeni anahtarınız</h2>
          <p className="text-sm text-on-surface">Bu anahtarı şimdi kopyalayıp güvenli bir yere kaydedin. Bu sayfadan çıktığınızda bir daha gösterilmez; kaybederseniz yeni bir anahtar oluşturun.</p>
          <code className="block break-all rounded-lg bg-surface-container p-2 text-sm select-all" data-testid="channel-secret">{secret}</code>
          <div className="flex flex-wrap gap-2">
            <Button icon="content_copy" className="min-h-11" onClick={() => void copy()}>Kopyala</Button>
            <Button variant="ghost" className="min-h-11" onClick={() => setSecret(null)}>Kaydettim, gizle</Button>
          </div>
        </Card>
      )}

      <Card className="p-3">
        <form noValidate onSubmit={create} className="space-y-3">
          <h2 className="font-medium text-on-surface">Yeni anahtar</h2>
          <label className="block space-y-1 max-w-md">
            <span className="text-[11px] font-medium text-on-surface-variant">Ad</span>
            <input className={cn(inputClass, 'min-h-11')} value={name} maxLength={80} placeholder="Örn. Resepsiyon programı"
              onChange={e => setName(e.target.value)} {...fieldErrorProps('ck-name-err', shown.name)} />
            {shown.name && <span id="ck-name-err" className="text-xs text-error">{shown.name}</span>}
          </label>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-on-surface">Yetkiler</legend>
            <div className="flex flex-wrap gap-2">
              {CHANNEL_PERMISSIONS.map(p => (
                <label key={p.value} className={cn('min-h-11 inline-flex items-center gap-2 rounded-lg border px-3 text-sm cursor-pointer active:bg-surface-container',
                  perms.includes(p.value) ? 'border-primary bg-primary-fixed' : 'border-outline-variant')}>
                  <input type="checkbox" checked={perms.includes(p.value)} aria-invalid={shown.permissions ? true : undefined}
                    onChange={() => setPerms(l => (l.includes(p.value) ? l.filter(x => x !== p.value) : [...l, p.value]))} />
                  {p.label}
                </label>
              ))}
            </div>
            {shown.permissions && <p className="text-xs text-error">{shown.permissions}</p>}
          </fieldset>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" icon="key" className="min-h-11" disabled={busy}>{busy ? 'Oluşturuluyor' : 'Anahtar oluştur'}</Button>
            <FormError message={error} attempt={attempt} className="text-sm text-error w-full" />
          </div>
        </form>
      </Card>

      <Card className="p-3 space-y-2">
        <h2 className="font-medium text-on-surface">Anahtarlarınız</h2>
        {loadError ? <p className="text-sm text-error">{sectionErrorMessage(loadError, membership?.roles, 'Anahtarlar yüklenemedi')}</p>
          : keys.length === 0 ? <p className="text-sm text-on-surface-variant">Henüz anahtar yok. Bir program bağlamak istediğinizde yukarıdan oluşturun.</p>
          : (
            <ul className="divide-y divide-outline-variant/50">
              {keys.map(k => {
                const st = keyStatus(k);
                return (
                  <li key={k.id} className="py-2 flex flex-wrap items-center gap-2">
                    <div className="flex-1 min-w-[220px] text-sm">
                      <div className="font-medium text-on-surface">{k.name} <span className="font-normal text-on-surface-variant">({k.prefix}...)</span></div>
                      <div className="text-xs text-on-surface-variant">{permissionsText(k.permissions)}. {lastUsedText(k)}</div>
                    </div>
                    <StatusPill tone={st.tone}>{st.label}</StatusPill>
                    {!k.revokedAt && <Button variant="ghost" icon="block" className="min-h-11" disabled={busy} onClick={() => void revoke(k)}>İptal et</Button>}
                  </li>
                );
              })}
            </ul>
          )}
      </Card>
    </div>
  );
}
