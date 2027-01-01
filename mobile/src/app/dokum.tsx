import { useT } from '@/i18n/LanguageContext';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { api, ApiError } from '@/api';
import { Button, ErrorBanner, Muted } from '@/components/ui';
import { DateField } from '@/components/DateField';
import { Section, StackScreen } from '@/features/account/AccountUi';
import { space } from '@/theme/theme';
import { formatDay, formatTry, istanbulToday } from '@/features/group/groupRequest';
import {
  STATEMENT_BY_LABEL, STATEMENT_INTRO, STATEMENT_TITLE, monthRange, statementKinds, statementPaths, statementRangeError,
  type Statement, type StatementBy,
} from '@/features/orders/statement';

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateOf = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

/** COMPANY-CUSTOMERS-CONTRACT 2 app twin of /orders/dokum: range, date kind, rows with totals, shared as a PDF. */
export default function StatementScreen() {
  const { t, lang } = useT();
  const first = monthRange(istanbulToday());
  const [from, setFrom] = useState(first.from);
  const [to, setTo] = useState(first.to);
  const [by, setBy] = useState<StatementBy>('PURCHASE');
  const [data, setData] = useState<Statement | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const m = (v: number) => formatTry(v, lang);

  async function load() {
    const wrong = statementRangeError(from, to);
    if (wrong) { setMsg(t(wrong)); return; }
    setBusy(true); setMsg(null);
    try { setData(await api.get<Statement>(statementPaths.json(from, to, by))); }
    catch (e) { setMsg(e instanceof ApiError ? t(e.message) : t('Döküm yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.')); }
    finally { setBusy(false); }
  }

  async function share(s: Statement) {
    const head = ['Sipariş no', 'Satın alma', 'Tür', 'Açıklama', 'Yolcular', 'Hizmet tarihleri', 'Brüt', 'KDV', 'Hizmet bedeli', 'İade', 'Kalan', 'Fatura unvanı', 'Masraf ya da proje kodu'];
    const rows = s.rows.map((r) => [r.orderCode + (r.share ? ` (${t('sizin payınız')})` : ''), formatDay(r.purchaseDate, lang), statementKinds(r, t), r.description, r.travellers,
      `${formatDay(r.serviceStart, lang)}${r.serviceEnd && r.serviceEnd !== r.serviceStart ? ` - ${formatDay(r.serviceEnd, lang)}` : ''}`,
      m(r.gross), m(r.vat), m(r.serviceFee), m(r.refunded), m(r.remaining), r.invoiceTitle ?? '', r.costCode ?? '']);
    const html = `<html><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:12mm}body{font-family:sans-serif;font-size:9pt}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ccc;padding:3px;text-align:left;vertical-align:top}tr{break-inside:avoid}</style></head><body>
<h2>${esc(t('Waylo sipariş dökümü, {from} - {to}', { from: formatDay(s.from, lang), to: formatDay(s.to, lang) }))}</h2>
<p>${esc(t(STATEMENT_BY_LABEL[s.by]))}. ${esc(t('Belge fatura yerine geçmez.'))}</p>
<table><thead><tr>${head.map((h) => `<th>${esc(t(h))}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
<tfoot><tr><th colspan="6">${esc(t('Toplam ({count} satır)', { count: s.totals.count }))}</th><th>${m(s.totals.gross)}</th><th>${m(s.totals.vat)}</th><th>${m(s.totals.serviceFee)}</th><th>${m(s.totals.refunded)}</th><th>${m(s.totals.remaining)}</th><th></th><th></th></tr></tfoot></table></body></html>`;
    try {
      if (Platform.OS === 'web') { await Print.printAsync({ html }); return; }
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: t(STATEMENT_TITLE) });
    } catch { setMsg(t('Dosya oluşturulamadı. Tekrar deneyin.')); }
  }

  return (
    <StackScreen title={t(STATEMENT_TITLE)} subtitle={t(STATEMENT_INTRO)}>
      <Section>
        <DateField label={t('Başlangıç')} value={dateOf(from)} onChange={(d) => setFrom(isoOf(d))} />
        <DateField label={t('Bitiş')} value={dateOf(to)} minimumDate={dateOf(from)} onChange={(d) => setTo(isoOf(d))} />
        <View style={{ gap: space.sm }}>
          {(Object.keys(STATEMENT_BY_LABEL) as StatementBy[]).map((k) => (
            <Button key={k} kind={by === k ? 'primary' : 'secondary'} title={t(STATEMENT_BY_LABEL[k])} onPress={() => setBy(k)} />
          ))}
        </View>
        <Button title={busy ? t('Yükleniyor...') : t('Dökümü göster')} disabled={busy} onPress={load} />
        <ErrorBanner message={msg} />
      </Section>
      {data ? (
        <Section title={t('Toplam ({count} satır)', { count: data.totals.count })}>
          <Muted>{`${t('Brüt')}: ${m(data.totals.gross)}, ${t('KDV')}: ${m(data.totals.vat)}, ${t('Hizmet bedeli')}: ${m(data.totals.serviceFee)}`}</Muted>
          <Muted>{`${t('İade')}: ${m(data.totals.refunded)}, ${t('Kalan')}: ${m(data.totals.remaining)}`}</Muted>
          {data.rows.length === 0 ? <Muted>{t('Bu aralıkta ödenmiş sipariş yok.')}</Muted> : data.rows.map((r) => (
            <Muted key={`${r.orderId}-${r.share}`}>{`#${r.orderCode}${r.share ? ` (${t('sizin payınız')})` : ''}, ${formatDay(r.purchaseDate, lang)}, ${statementKinds(r, t)}: ${r.description}. ${m(r.gross)}${r.refunded ? `, ${t('İade')} ${m(r.refunded)}` : ''}${r.costCode ? `, ${r.costCode}` : ''}`}</Muted>
          ))}
          <Button kind="secondary" title={t('PDF olarak paylaş')} onPress={() => { void share(data); }} />
        </Section>
      ) : null}
    </StackScreen>
  );
}
