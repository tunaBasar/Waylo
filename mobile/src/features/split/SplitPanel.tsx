import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { ApiError, lostAnswer, RELOADED_AFTER_DROP_TEXT, type Order, type SplitShare, type SplitView } from '@/api';
import type { Theme } from '@/theme/theme';
import { space } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { TermHelp } from '@/components/TermHelp';
import { ApproxForeign, LiraPaymentNote } from '@/i18n/ForeignPrice';
import { useAuth } from '@/features/auth/AuthContext';
import { useAsync } from '@/features/useAsync';
import { useOnline } from '@/features/network/NetworkContext';
import { Card, ErrorBanner, Field, Muted, TestBanner } from '@/components/ui';
import { StatusPill } from '@/components/StatusPill';
import { money } from '@/features/format';
import { friendsApi, payShareSandbox, splitApi } from './api';
import { RowButton } from './SplitUi';
import { HostedPay } from '@/features/orders/HostedPay';
import { useInvoicePayTitle } from '@/features/orders/OrderInvoiceBlock';
import { ensureInvoiceSaved } from '@/features/orders/invoiceGate';
import { LegalAcceptBox } from '@/features/legal/LegalAcceptBox';
import { announceLegalMissing, legalGate } from '@/features/legal/payGate';
import { legalAcceptTexts } from '@/features/legal/legalTexts';
import { deadlineText, isConsentCode, PAY_OTHER_SHARE_TEXT, sharePreview, weightedShares, MAX_SPLIT_PEOPLE, shareStatusText, shareTone, SPLIT_OUTCOME_TEXT, splitBlockedText, splitErrorMessage, splitStatusText, splitRefundRows, SPLIT_CANCEL_NONE_PAID, SPLIT_CANCEL_REFUND_HEAD, paidShareWaitText } from './rules';

type TFn = ReturnType<typeof useT>['t'];
const errText = (e: unknown, fallback: string, t: TFn) => t(e instanceof ApiError ? splitErrorMessage(e) : fallback);

/** Owner of an unpaid order: choose friends, see the equal shares, start the split. */
export function StartSplit({ order, onStarted }: { order: Order; onStarted: () => void }) {
  const { color, type } = useTheme();
  const { t, locale } = useT();
  const s = useStyles(makeStyles);
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const friends = useAsync(() => friendsApi.list(), [], open);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const preview = sharePreview(order.totalAmount, picked.length);
  // D145: how many people each one pays for (missing = 1), the owner too
  const [parts, setParts] = useState<Record<string, number>>({});
  const [ownerParts, setOwnerParts] = useState(1);
  const partsOf = (id: string) => parts[id] ?? 1;
  const weights = [ownerParts, ...picked.map(partsOf)];
  const people = weights.reduce((a, b) => a + b, 0);
  const weighted = weights.some((w) => w > 1);
  const tooMany = people > MAX_SPLIT_PEOPLE;
  const wShares = weighted && !tooMany ? weightedShares(order.totalAmount, weights) : null;

  const blocked = splitBlockedText(order.items);
  if (blocked) return <Muted>{t(blocked)}</Muted>;
  if (!open) return <View><RowButton tone="neutral" title={t('Hesabı bölüştür')} onPress={() => setOpen(true)} /><TermHelp term="Hesabı bölüştür" /></View>;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 9 ? [...p, id] : p));
  async function confirm() {
    if (picked.length === 0) return;
    setBusy(true); setMsg(null);
    try { await splitApi.start(order.id, picked, ownerParts, Object.fromEntries(picked.map((id) => [id, partsOf(id)]))); onStarted(); }
    catch (e) { setMsg(errText(e, 'Hesap bölüşülemedi', t)); }
    finally { setBusy(false); }
  }
  const list = friends.data ?? [];
  return (
    <Card>
      <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{t('Hesabı bölüştür')}</Text>
      <Muted>{t('Arkadaşlarınızı seçin. Herkes eşit pay öder, kuruş farkı size eklenir. Biri birkaç kişi için ödüyorsa kişi sayısını artırın.')}</Muted>
      <ErrorBanner message={friends.error} />
      {!friends.loading && !friends.error && list.length === 0 ? <Muted>{t('Henüz arkadaşınız yok. Profilden “Arkadaşlarım” sayfasına gidin.')}</Muted> : null}
      <View style={s.wrap}>
        {list.map((f) => {
          const on = picked.includes(f.userId);
          return (
            <RowButton key={f.userId} tone={on ? 'primary' : 'neutral'} title={on ? `✓ ${f.displayName}` : f.displayName}
              label={`${f.displayName}, ${on ? t('seçili') : t('seçili değil')}`} onPress={() => toggle(f.userId)} />
          );
        })}
      </View>
      {picked.length > 0 ? (
        <>
          {[{ id: '', name: t('Siz'), n: ownerParts, set: setOwnerParts },
            ...picked.map((id) => ({ id, name: list.find((f) => f.userId === id)?.displayName ?? '', n: partsOf(id), set: (v: number) => setParts((p) => ({ ...p, [id]: v })) }))]
            .map((r) => (
              <View key={r.id || 'owner'} style={s.wrap}>
                <Text style={[type.bodyLg, { color: color.onSurface }]}>{t('{name}: {n} kişi', { name: r.name, n: r.n })}</Text>
                <RowButton tone="neutral" title="−" label={t('{name} için bir kişi az', { name: r.name })} disabled={r.n <= 1} onPress={() => r.set(r.n - 1)} />
                <RowButton tone="neutral" title="+" label={t('{name} için bir kişi fazla', { name: r.name })} disabled={r.n >= 9 || people >= MAX_SPLIT_PEOPLE} onPress={() => r.set(r.n + 1)} />
              </View>
            ))}
          {tooMany ? <Muted>{t('Bölüşmede en fazla {max} kişi olabilir, şu an {n} kişi seçili.', { max: MAX_SPLIT_PEOPLE, n: people })}</Muted> : null}
        </>
      ) : null}
      {wShares ? (
        <>
          <Text style={[type.bodyLg, { color: color.onSurface }]}>{t('Siz, {n} kişi için: {amount}', { n: ownerParts, amount: money(wShares[0], order.currency, locale) })}</Text>
          {picked.map((id, i) => (
            <Text key={id} style={[type.bodyLg, { color: color.onSurface }]}>{t('{name}, {n} kişi için: {amount}', { name: list.find((f) => f.userId === id)?.displayName ?? '', n: partsOf(id), amount: money(wShares[i + 1], order.currency, locale) })}</Text>
          ))}
          <Muted>{t('Herkesin payını son ödeme saatine kadar ödemesi gerekir: en fazla 24 saat, yolculuk yakınsa daha kısa. Ödemeyen olursa sipariş iptal edilir ve yapılan ödemeler iade edilir.')}</Muted>
        </>
      ) : preview && !weighted ? (
        <>
          <Text style={[type.bodyLg, { color: color.onSurface }]}>{t('{people} kişi: her arkadaş {each}, sizin payınız {owner}', { people: preview.people, each: money(preview.each, order.currency, locale), owner: money(preview.owner, order.currency, locale) })}</Text>
          <Muted>{t('Herkesin payını son ödeme saatine kadar ödemesi gerekir: en fazla 24 saat, yolculuk yakınsa daha kısa. Ödemeyen olursa sipariş iptal edilir ve yapılan ödemeler iade edilir.')}</Muted>
        </>
      ) : null}
      <ErrorBanner message={msg} />
      <View style={s.wrap}>
        <RowButton title={busy ? t('İşleniyor...') : t('Bölüşmeyi başlat')} disabled={busy || !online || picked.length === 0 || tooMany} onPress={confirm} />
        <RowButton tone="neutral" title={t('Vazgeç')} onPress={() => setOpen(false)} />
      </View>
    </Card>
  );
}

function ShareRow({ order, share, split, mine, isOwner, onChanged, busy, setBusy, setMsg }: {
  order: Order; share: SplitShare; split: SplitView; mine: boolean; isOwner: boolean; onChanged: () => void;
  busy: boolean; setBusy: (b: boolean) => void; setMsg: (m: string | null) => void;
}) {
  const { color, type } = useTheme();
  const { t, locale } = useT();
  const s = useStyles(makeStyles);
  const online = useOnline();
  const { user } = useAuth();
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [reassign, setReassign] = useState(false);
  const [hostedIntent, setHostedIntent] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false); // DECISIONS-3112 6.3: this payer's box for this share
  const [legalMsg, setLegalMsg] = useState<string | null>(null);
  const legalOk = () => legalGate(accepted, () => { const m = t(legalAcceptTexts((order.items ?? []).map((i) => i.vertical)).required); setLegalMsg(m); announceLegalMissing(m); });
  const onAccepted = (a: boolean) => { setAccepted(a); if (a) setLegalMsg(null); };
  const legalLine = legalMsg && !accepted ? <ErrorBanner message={legalMsg} /> : null;
  const payMineTitle = useInvoicePayTitle(order.id, t('Payımı öde')); // DECISIONS-3112 7.1
  const friends = useAsync(() => friendsApi.list(), [], reassign);
  const open = split.status === 'OPEN';
  const payable = open && (share.status === 'ACCEPTED' || (!mine && share.status === 'INVITED'));

  async function run(fn: () => Promise<unknown>, fallback: string) {
    setBusy(true); setMsg(null);
    try { await fn(); onChanged(); }
    catch (e) {
      if (lostAnswer(e)) { onChanged(); setMsg(t(RELOADED_AFTER_DROP_TEXT)); return; }
      setMsg(errText(e, fallback, t));
    }
    finally { setBusy(false); }
  }
  const who0 = mine ? `${share.displayName} ${t('(siz)')}` : share.displayName;
  const who = (share.parts ?? 1) > 1 ? `${who0}, ${t('{n} kişi', { n: share.parts ?? 1 })}` : who0;
  return (
    <View style={s.share}>
      <View style={s.top}>
        <Text style={[type.bodyLg, { color: color.onSurface, flex: 1 }]}>{who}</Text>
        <Text style={[type.monoMd, { color: color.onSurface }]}>{money(share.amount, share.currency, locale)}</Text>
        {share.currency === 'TRY' ? <ApproxForeign amount={share.amount} /> : null}
      </View>
      <View style={s.top}>
        <StatusPill tone={shareTone(share.status)} text={t(shareStatusText(share.status))} />
        {share.status === 'PAID' && share.paidByDisplayName && share.paidByDisplayName !== share.displayName ? <Muted>{`${t('Ödeyen')}: ${share.paidByDisplayName}`}</Muted> : null}
      </View>
      <View style={s.wrap}>
        {mine && open && share.status === 'INVITED' ? (
          <>
            <RowButton title={t('Kabul et')} label={t('Payı kabul et')} disabled={busy} onPress={() => run(() => splitApi.accept(order.id, share.shareId), 'Kabul edilemedi')} />
            <RowButton tone="neutral" title={t('Reddet')} label={t('Payı reddet')} disabled={busy} onPress={() => run(() => splitApi.decline(order.id, share.shareId), 'Reddedilemedi')} />
          </>
        ) : null}
        {mine && open && share.status === 'ACCEPTED' ? <LegalAcceptBox orderId={order.id} verticals={(order.items ?? []).map((i) => i.vertical)} shareId={share.shareId} onChange={onAccepted} /> : null}
        {mine && open && share.status === 'ACCEPTED' ? legalLine : null}
        {mine && open && share.status === 'ACCEPTED' ? (
          <RowButton title={payMineTitle} disabled={busy || !online} onPress={() => legalOk() && run(async () => { if (!(await ensureInvoiceSaved(order.id))) return; setHostedIntent(await payShareSandbox(order.id, share.shareId)); }, 'Ödeme başarısız')} />
        ) : null}
        {!mine && payable && !codeSent ? (
          <View style={s.code}>
            <RowButton tone="neutral" title={t('Başkasının payını öde')} label={t('{name} payını öde', { name: share.displayName })} disabled={busy || !online}
              onPress={() => run(async () => { await splitApi.requestConsent(order.id, share.shareId); setCodeSent(true); }, 'Kod istenemedi')} />
            <Muted>{t(PAY_OTHER_SHARE_TEXT)}</Muted>
          </View>
        ) : null}
        {isOwner && open && share.status === 'DECLINED' && !reassign ? <RowButton tone="neutral" title={t('Yeniden ata')} label={t('{name} payını yeniden ata', { name: share.displayName })} onPress={() => setReassign(true)} /> : null}
      </View>
      {!mine && payable && codeSent ? (
        <View style={s.code}>
          <Muted>{t('Kod {name} kişisine gönderildi (10 dakika geçerli). Kodu ondan öğrenin.', { name: share.displayName })}</Muted>
          <Field label={t('6 haneli kod')} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} />
          <LegalAcceptBox orderId={order.id} verticals={(order.items ?? []).map((i) => i.vertical)} shareId={share.shareId} onChange={onAccepted} />
          {legalLine}
          <View style={s.wrap}>
            <RowButton title={t('Öde')} label={t('Kodla payı öde')} disabled={busy || !online || !isConsentCode(code)}
              onPress={() => legalOk() && run(async () => { if (!(await ensureInvoiceSaved(order.id))) return; setHostedIntent(await payShareSandbox(order.id, share.shareId, code)); setCodeSent(false); setCode(''); }, 'Ödeme başarısız')} />
            <RowButton tone="neutral" title={t('Vazgeç')} onPress={() => { setCodeSent(false); setCode(''); }} />
          </View>
        </View>
      ) : null}
      {hostedIntent ? <HostedPay orderId={order.id} createIntent={async () => hostedIntent} onDone={onChanged} disabled={busy || !online} /> : null}
      {reassign ? (
        <View style={s.code}>
          <Muted>{t('Payı kime atayalım?')}</Muted>
          <View style={s.wrap}>
            {user ? <RowButton tone="neutral" title={t('Ben öderim')} disabled={busy} onPress={() => run(async () => { await splitApi.reassign(order.id, share.shareId, user.id); setReassign(false); }, 'Atanamadı')} /> : null}
            {(friends.data ?? []).map((f) => (
              <RowButton key={f.userId} tone="neutral" title={f.displayName} label={t('Payı {name} kişisine ata', { name: f.displayName })} disabled={busy}
                onPress={() => run(async () => { await splitApi.reassign(order.id, share.shareId, f.userId); setReassign(false); }, 'Atanamadı')} />
            ))}
            <RowButton tone="neutral" title={t('Vazgeç')} onPress={() => setReassign(false)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Split panel on an order that is being split (or was). */
export function SplitPanel({ order, split, isOwner, onChanged, testMode = false }: { order: Order; split: SplitView; isOwner: boolean; onChanged: () => void; testMode?: boolean }) {
  const { color, type } = useTheme();
  const { t, locale } = useT();
  const s = useStyles(makeStyles);
  const online = useOnline();
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const open = split.status === 'OPEN';
  const refunds = splitRefundRows(split.shares);
  useEffect(() => {
    if (!open) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [open]);
  const deadline = split.deadlineAt;
  const left = deadlineText(deadline, now, t);
  const hasMine = split.shares.some((x) => x.shareId === split.myShareId);
  const minePaid = split.shares.find((x) => x.shareId === split.myShareId && x.status === 'PAID');

  async function cancel() {
    setBusy(true); setMsg(null);
    try { await splitApi.cancel(order.id); setConfirmCancel(false); onChanged(); }
    catch (e) { setMsg(errText(e, 'İptal edilemedi', t)); }
    finally { setBusy(false); }
  }
  return (
    <Card>
      <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{t('Hesap bölüşülüyor')}</Text>
      <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t(splitStatusText(split.status))}</Text>
      {open && order.ownerDisplayName && !isOwner ? <Muted>{`${t('Sipariş sahibi')}: ${order.ownerDisplayName}`}</Muted> : null}
      {open ? <Text accessibilityLiveRegion="polite" style={[type.labelLg, { color: left ? color.onSurface : color.error }]}>{left ? `${t('Kalan süre')}: ${left}` : t('Süre doldu, sipariş kısa süre içinde iptal edilir.')}</Text> : null}
      {open && minePaid ? <Muted>{paidShareWaitText(deadline, money(minePaid.amount, minePaid.currency, locale), t, locale)}</Muted> : null}
      {open ? <Muted>{t(SPLIT_OUTCOME_TEXT)}</Muted> : null}
      {open && hasMine && testMode ? <><TestBanner /><LiraPaymentNote /></> : null}
      <ErrorBanner message={msg} />
      {split.shares.map((sh) => (
        <ShareRow key={sh.shareId} order={order} share={sh} split={split} mine={sh.shareId === split.myShareId} isOwner={isOwner}
          onChanged={onChanged} busy={busy} setBusy={setBusy} setMsg={setMsg} />
      ))}
      {(isOwner && open && confirmCancel) || (split.status === 'CANCELLED' && refunds.length > 0) ? (
        <View accessibilityRole="summary">
          <Text style={[type.labelLg, { color: color.onSurface }]}>{refunds.length > 0 ? t(SPLIT_CANCEL_REFUND_HEAD) : t(SPLIT_CANCEL_NONE_PAID)}</Text>
          {refunds.map((r, i) => <Text key={i} style={[type.bodyMd, { color: color.onSurface }]}>{`${r.name}: ${money(r.amount, r.currency, locale)}`}</Text>)}
        </View>
      ) : null}
      {isOwner && open ? (
        confirmCancel ? (
          <View style={s.wrap}>
            <RowButton tone="danger" title={t('Bölüşmeyi ve siparişi iptal et')} disabled={busy || !online} onPress={cancel} />
            <RowButton tone="neutral" title={t('Vazgeç')} onPress={() => setConfirmCancel(false)} />
          </View>
        ) : <RowButton tone="danger" title={t('Bölüşmeyi iptal et')} disabled={busy} onPress={() => setConfirmCancel(true)} />
      ) : null}
      {isOwner && open ? <Muted>{t('İptal ederseniz sipariş iptal olur ve ödenen paylar iade edilir.')}</Muted> : null}
    </Card>
  );
}

const makeStyles = ({ color }: Theme) => StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' },
  share: { gap: space.sm, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: color.outlineVariant },
  code: { gap: space.sm },
});
