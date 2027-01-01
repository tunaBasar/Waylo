import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError } from '@/api';
import { Button, ErrorBanner } from '@/components/ui';
import { SpecialRequestField } from '@/components/SpecialRequestField';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import {
  FLIGHT_NEED_TEXT, OTHER_GUESTS_LABEL, draftProblem, guestNamesLine, otherGuestSlots, specialStatusText,
  type SpecialDraft, type SpecialRequestView, type SpecialVertical,
} from './specialRequests';
import { specialRequestsApi } from './api';

interface ItemLike { id: string; vertical: string; description: string; adults?: number | null; childrenCount?: number | null }
const isSpecial = (v: string): v is SpecialVertical => v === 'HOTEL' || v === 'CAR' || v === 'BUS';

/** D129 on the order screen, twin of the web's OrderSpecialRequests: request, further guests, the company's answer, edit while unpaid. */
export function OrderSpecialRequests({ order }: { order: { id: string; status: string; items?: ItemLike[] | null } }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const [rows, setRows] = useState<SpecialRequestView[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<SpecialDraft>({ text: '' });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const items = (order.items ?? []).filter((i) => isSpecial(i.vertical));
  const hasFlight = (order.items ?? []).some((i) => i.vertical === 'FLIGHT');
  const pending = order.status === 'PENDING';

  const load = useCallback(() => {
    specialRequestsApi.forOrder(order.id).then((r) => setRows(r ?? [])).catch(() => setRows([]));
  }, [order.id]);
  useEffect(() => { if (items.length > 0) load(); }, [load, items.length]);

  if (items.length === 0 && !hasFlight) return null;

  async function save(itemId: string) {
    const problem = draftProblem(draft, t);
    if (problem) { setError(problem); return; }
    setSaving(true); setError(null);
    try {
      await specialRequestsApi.put(order.id, itemId, draft);
      setEditing(null);
      load();
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'SPECIAL_REQUEST_INVALID' ? t('İsteğinizde bağlantı, < > işaretleri veya fazla uzun metin var.')
        : e instanceof ApiError && e.code === 'SPECIAL_REQUEST_LIMIT' ? t('Bu isteği çok kez değiştirdiniz.')
          : t('İstek kaydedilemedi, tekrar deneyin.'));
    } finally { setSaving(false); }
  }

  return (
    <View style={{ gap: space.sm }}>
      {items.map((item) => {
        const row = rows?.find((r) => r.orderItemId === item.id);
        if (!row && !pending) return null;
        const names = guestNamesLine(row?.guestNames);
        const status = specialStatusText(row?.status ?? null, t);
        return (
          <View key={item.id} style={s.box}>
            {items.length > 1 ? <Text style={[type.labelLg, { color: color.onSurface }]}>{item.description}</Text> : null}
            {names ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${t(OTHER_GUESTS_LABEL)}: ${names}`}</Text> : null}
            {row?.text ? <Text style={[type.bodyMd, { color: color.onSurface }]}>{`${t('Özel istek')}: ${row.text}`}</Text> : null}
            {status ? <Text style={[type.labelLg, { color: color.onSurface }]}>{row?.answerNote ? `${status} · ${row.answerNote}` : status}</Text> : null}
            {pending && editing !== item.id ? (
              <Button kind="secondary" title={row ? t('İsteği değiştir') : t('Özel istek ekleyin')}
                onPress={() => { setDraft({ text: row?.text ?? '', guestNames: row?.guestNames ?? undefined }); setEditing(item.id); setError(null); }} />
            ) : null}
            {pending && editing === item.id ? (
              <View style={{ gap: space.sm }}>
                <SpecialRequestField vertical={item.vertical as SpecialVertical} value={draft} onChange={setDraft}
                  otherGuests={item.vertical === 'HOTEL' ? otherGuestSlots(item.adults ?? 0, item.childrenCount ?? 0) : 0} />
                <ErrorBanner message={error} />
                <Button title={saving ? t('Kaydediliyor...') : t('Kaydet')} disabled={saving} onPress={() => { void save(item.id); }} />
                <Button kind="secondary" title={t('Vazgeç')} onPress={() => setEditing(null)} />
              </View>
            ) : null}
          </View>
        );
      })}
      {hasFlight ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t(FLIGHT_NEED_TEXT)}</Text> : null}
    </View>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  box: { backgroundColor: color.surfaceContainer, borderRadius: radius.md, padding: space.md, gap: space.xs },
});
