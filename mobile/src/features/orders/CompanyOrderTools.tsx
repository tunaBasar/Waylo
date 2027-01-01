import { useT } from '@/i18n/LanguageContext';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { api, ApiError } from '@/api';
import { Button, ErrorBanner, Field, Muted } from '@/components/ui';
import { NavRow, Section } from '@/features/account/AccountUi';
import { space } from '@/theme/theme';
import { COST_CODE_HINT, COST_CODE_LABEL, STATEMENT_TITLE, normalizeCostCode, statementPaths } from './statement';
import { companyProfilePaths } from './company-profile';

/** COMPANY-CUSTOMERS-CONTRACT 2 and 3.4 app: the company rows on "Seyahatlerim". */
export function OrdersCompanyLinks() {
  const { t } = useT();
  const router = useRouter();
  return (
    <Section>
      <NavRow icon="table" label={t(STATEMENT_TITLE)} onPress={() => router.push('/dokum' as Href)} />
      <NavRow icon="domain" label={t('Şirket bilgilerim')} onPress={() => router.push('/sirket' as Href)} last />
    </Section>
  );
}

/** COMPANY-CUSTOMERS-CONTRACT 3.4 app: "Muhasebeye gönder" to the stored address only, 5 a day. */
export function SendToAccounting({ orderId, owner }: { orderId: string; owner: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (!owner) return null;
  async function send() {
    setBusy(true); setMsg(null); setDone(null);
    try {
      const r = await api.post<{ sentTo: string; sentToday: number; limit: number }>(companyProfilePaths.sendToAccounting(orderId), {});
      setDone(t('Belge {to} adresine gönderildi. Bugün {count}/{limit}.', { to: r.sentTo, count: r.sentToday, limit: r.limit }));
    } catch (e) { setMsg(e instanceof ApiError ? t(e.message) : t('Gönderilemedi. Tekrar deneyin.')); }
    finally { setBusy(false); }
  }
  return (
    <View style={{ gap: space.xs }}>
      <Button kind="secondary" title={t('Muhasebeye gönder')} disabled={busy} onPress={send} />
      {done ? <Muted>{done}</Muted> : null}
      <ErrorBanner message={msg} />
      {msg ? <Button kind="secondary" title={t('Şirket bilgilerim')} onPress={() => router.push('/sirket' as Href)} /> : null}
    </View>
  );
}

/** COMPANY-CUSTOMERS-CONTRACT 2.2 app: the optional cost code of an own order, before and after paying. */
export function CostCodeField({ orderId, owner }: { orderId: string; owner: boolean }) {
  const { t } = useT();
  const [code, setCode] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!owner) return;
    let alive = true;
    api.get<{ costCode: string | null }>(statementPaths.costCode(orderId))
      .then((r) => { if (alive) { setCode(r?.costCode ?? null); setLoaded(true); } })
      .catch(() => { /* hidden */ });
    return () => { alive = false; };
  }, [orderId, owner]);

  if (!owner || !loaded) return null;
  async function save() {
    const { value, error } = normalizeCostCode(draft);
    if (error) { setMsg(t(error)); return; }
    setBusy(true); setMsg(null);
    try {
      setCode((await api.put<{ costCode: string | null }>(statementPaths.costCode(orderId), { costCode: value }))?.costCode ?? null);
      setEditing(false);
    } catch (e) { setMsg(e instanceof ApiError ? t(e.message) : t('Kaydedilemedi. Tekrar deneyin.')); }
    finally { setBusy(false); }
  }
  if (!editing) {
    return (
      <View style={{ gap: space.xs }}>
        <Muted>{`${t(COST_CODE_LABEL)}: ${code ?? t('yok')}`}</Muted>
        <Button kind="secondary" title={code ? t('Değiştir') : t('Ekle')} onPress={() => { setDraft(code ?? ''); setEditing(true); }} />
      </View>
    );
  }
  return (
    <View style={{ gap: space.xs }}>
      <Field label={t(COST_CODE_LABEL)} value={draft} onChangeText={setDraft} maxLength={40} autoCapitalize="characters" />
      <Muted>{t(COST_CODE_HINT)}</Muted>
      <ErrorBanner message={msg} />
      <Button title={t('Kaydet')} disabled={busy} onPress={save} />
      <Button kind="secondary" title={t('Vazgeç')} onPress={() => setEditing(false)} />
    </View>
  );
}
