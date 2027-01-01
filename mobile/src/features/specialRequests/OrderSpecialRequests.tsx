import { displayItemText } from '@/features/format';
import { useCallback, useEffect, useState } from 'react';
import { mentionsPet, noAnswerText, petFeeNote } from '@/features/pets/petRules';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError } from '@/api';
import { Button, ErrorBanner, Field } from '@/components/ui';
import { SpecialRequestField } from '@/components/SpecialRequestField';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import {
  FLIGHT_NEED_TEXT, flightNeedFacts, canChangeGuestNames, draftProblem, guestNameProblem, roomNamesLine, roomSlots, specialStatusText,
  type SpecialDraft, type SpecialRequestView, type SpecialVertical,
} from './specialRequests';
import { specialRequestsApi } from './api';

interface ItemLike {
  id: string; vertical: string; description: string; adults?: number | null; childrenCount?: number | null;
  checkIn?: string | null; cancelOutcome?: string | null; guestFirstName?: string | null; guestLastName?: string | null;
  roomGuests?: unknown;
  freeCancellationUntil?: string | null;
  flight?: { airline?: string | null; flightNumber?: string | null; pnr?: string | null } | null;
}
type Rooms = { adults: number; children?: number | null; childrenAges?: number[] | null }[];
const isSpecial = (v: string): v is SpecialVertical => v === 'HOTEL' || v === 'CAR' || v === 'BUS' || v === 'TOUR';
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

/**
 * D129 on the order screen, twin of the web's OrderSpecialRequests: request, guests per room, the company's answer, edit
 * while unpaid, "Misafir adını değiştir" for a paid hotel until the check-in day (names only, the hotel is told).
 */
export function OrderSpecialRequests({ order, onChanged }: { order: { id: string; status: string; items?: ItemLike[] | null }; onChanged?: () => void }) {
  // z5: the saved lead name shows at once
  const [savedLead, setSavedLead] = useState<Record<string, string>>({});
  const { t } = useT();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const [rows, setRows] = useState<SpecialRequestView[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<SpecialDraft>({ text: '' });
  const [lead, setLead] = useState({ first: '', last: '' });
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

  async function save(item: ItemLike, namesMode: boolean) {
    const problem = draftProblem(draft, t) ?? (namesMode ? guestNameProblem(lead.first, t) ?? guestNameProblem(lead.last, t) : null);
    if (problem) { setError(problem); return; }
    setSaving(true); setError(null);
    try {
      await specialRequestsApi.put(order.id, item.id, namesMode
        ? { text: draft.text, guestNames: draft.guestNames, ...(lead.first.trim() ? { leadFirstName: lead.first } : {}), ...(lead.last.trim() ? { leadLastName: lead.last } : {}) }
        : draft);
      setEditing(null);
      if (namesMode && (lead.first.trim() || lead.last.trim())) setSavedLead((m) => ({ ...m, [item.id]: `${lead.first.trim()} ${lead.last.trim()}`.trim() }));
      load();
      onChanged?.();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null;
      setError(code === 'SPECIAL_REQUEST_INVALID' ? t('İsteğinizde bağlantı, < > işaretleri veya fazla uzun metin var.')
        : code === 'SPECIAL_REQUEST_LIMIT' ? t('Bu isteği çok kez değiştirdiniz.')
          : code === 'GUEST_NAMES_CLOSED' ? t('Misafir adları giriş gününden sonra değiştirilemez.')
            : t('İstek kaydedilemedi, tekrar deneyin.'));
    } finally { setSaving(false); }
  }

  return (
    <View style={{ gap: space.sm }}>
      {items.map((item) => {
        const row = rows?.find((r) => r.orderItemId === item.id);
        const slots = item.vertical === 'HOTEL' ? roomSlots(item.roomGuests as Rooms | null, item.adults ?? 0, item.childrenCount ?? 0) : [];
        const namesMode = canChangeGuestNames(order, item, today());
        if (!row && !pending && !namesMode) return null;
        const leadName = savedLead[item.id] ?? [item.guestFirstName, item.guestLastName].filter(Boolean).join(' ');
        const names = roomNamesLine(leadName, row?.guestNames, t);
        const status = specialStatusText(row?.status ?? null, t);
        return (
          <View key={item.id} style={s.box}>
            {items.length > 1 ? <Text style={[type.labelLg, { color: color.onSurface }]}>{displayItemText(item.description, t)}</Text> : null}
            {row?.assistance ? <Text style={[type.bodyMd, { color: color.onSurface }]}>{row.assistance}</Text> : null}
            {names && (row?.guestNames || slots.length > 1) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${t('Misafirler')}: ${names}`}</Text> : null}
            {/* i3-3: the guests without a name are said, the button below adds them (free name change) */}
            {item.vertical === 'HOTEL' && leadName && Math.max(0, (item.adults ?? 0) + (item.childrenCount ?? 0) - 1 - (row?.guestNames ?? []).flat().filter((n) => n && n.trim()).length) > 0
              ? <Text style={[type.bodyMd, { color: color.onSurface }]} testID="guests-unnamed">{t('{count} kişi daha (adı girilmedi)', { count: Math.max(0, (item.adults ?? 0) + (item.childrenCount ?? 0) - 1 - (row?.guestNames ?? []).flat().filter((n) => n && n.trim()).length) })}</Text> : null}
            {row?.namesChangedAt ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Misafir adları değiştirildi, otele bildirildi.')}</Text> : null}
            {row?.text ? <Text style={[type.bodyMd, { color: color.onSurface }]}>{`${t('Özel istek')}: ${row.text}`}</Text> : null}
            {item.vertical === 'HOTEL' && mentionsPet(row?.text) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{petFeeNote(null, null, t)}</Text> : null}
            {status ? <Text style={[type.labelLg, { color: color.onSurface }]}>{row?.answerNote ? `${status} · ${row.answerNote}` : status}</Text> : null}
            {row?.status === 'OPEN' ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{noAnswerText(item.freeCancellationUntil, t)}</Text> : null}
            {(pending || (namesMode && slots.length > 0)) && editing !== item.id ? (
              <Button kind="secondary" title={namesMode ? t('Misafir adını değiştir') : row ? t('İsteği değiştir') : t('Özel istek ekleyin')}
                onPress={() => {
                  setDraft({ text: row?.text ?? '', guestNames: row?.guestNames ?? undefined });
                  setLead({ first: item.guestFirstName ?? '', last: item.guestLastName ?? '' });
                  setEditing(item.id); setError(null);
                }} />
            ) : null}
            {editing === item.id ? (
              <View style={{ gap: space.sm }}>
                {namesMode ? (
                  <>
                    <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Ücretsizdir. Giriş gününe kadar değiştirebilirsiniz, otele eski ve yeni ad bildirilir.')}</Text>
                    <Field label={slots.length > 1 ? t('1. oda, misafir adı') : t('Misafir adı')} value={lead.first} maxLength={80} autoCapitalize="words"
                      onChangeText={(v) => setLead((l) => ({ ...l, first: v }))} />
                    <Field label={t('Misafir soyadı')} value={lead.last} maxLength={80} autoCapitalize="words"
                      onChangeText={(v) => setLead((l) => ({ ...l, last: v }))} />
                  </>
                ) : null}
                <SpecialRequestField vertical={item.vertical as SpecialVertical} value={draft} onChange={setDraft} roomSlots={slots} namesOnly={namesMode} />
                <ErrorBanner message={error} />
                <Button title={saving ? t('Kaydediliyor...') : t('Kaydet')} disabled={saving} onPress={() => { void save(item, namesMode); }} />
                <Button kind="secondary" title={t('Vazgeç')} onPress={() => setEditing(null)} />
              </View>
            ) : null}
          </View>
        );
      })}
      {hasFlight ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t(FLIGHT_NEED_TEXT)}</Text> : null}
      {flightNeedFacts(order.items ?? [], t).map((line) => <Text key={line} selectable style={[type.labelLg, { color: color.onSurface }]} testID="flight-need-facts">{line}</Text>)}
    </View>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  box: { backgroundColor: color.surfaceContainer, borderRadius: radius.md, padding: space.md, gap: space.xs },
});
