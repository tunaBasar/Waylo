import { useState } from 'react';
import { useT } from '@/i18n/LanguageContext';
import { StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { ApiError } from '@/api';
import { Pressable } from '@/components/Tap';
import { AsyncView, Button } from '@/components/ui';
import { EmptyNote, StackScreen } from '@/features/account/AccountUi';
import { istanbulTodayIso } from '@/features/dates';
import { useAsync } from '@/features/useAsync';
import { travellersApi } from '@/features/travellers/api';
import { TravellerForm } from '@/features/travellers/TravellerForm';
import {
  ADD_TRAVELLER_TEXT, ageLine, DELETE_CONFIRM_TEXT, EMPTY_TEXT, fullName, MAX_TRAVELLERS, LIMIT_TEXT, sortTravellers, TRAVELLERS_TITLE,
  travellerErrorText, type Traveller, type TravellerInput,
} from '@/features/travellers/helpers';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';

const DELETE_FAILED_TEXT = 'Yolcu silinemedi. Tekrar deneyin.';

function TravellerRow({ t, today, onEdit, onDelete, busy, error }: {
  t: Traveller; today: string; onEdit: () => void; onDelete: () => void; busy: boolean; error: string | null;
}) {
  const s = useStyles(makeStyles);
  const { t: tx } = useT();
  const [confirm, setConfirm] = useState(false);
  const name = fullName(t);
  const age = ageLine(t, today, tx);
  const lines = [age, t.maskedIdentity].filter((x): x is string => !!x);
  return (
    <View style={s.card}>
      <View accessible accessibilityLabel={[name, ...lines].join(', ')} style={s.info}>
        <Text style={s.name}>{name}</Text>
        {lines.map((l) => <Text key={l} style={s.line}>{l}</Text>)}
      </View>
      {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.err}>{tx(error)}</Text> : null}
      {confirm ? (
        <View style={s.confirm}>
          <Text style={s.confirmText} accessibilityRole="alert">{tx(DELETE_CONFIRM_TEXT)}</Text>
          <View style={s.actions}>
            <Pressable accessibilityRole="button" accessibilityLabel={tx('Vazgeç')} onPress={() => setConfirm(false)} style={s.action}>
              <Text style={s.actionText}>{tx('Vazgeç')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={tx('Sil: {name}', { name })} accessibilityState={{ disabled: busy }} disabled={busy}
              onPress={onDelete} style={[s.action, s.dangerAction, busy && s.busy]}>
              <Text style={s.dangerText}>{tx('Sil')}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={s.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel={tx('Düzenle: {name}', { name })} onPress={onEdit} style={s.action}>
            <Text style={s.actionText}>{tx('Düzenle')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={tx('Sil: {name}', { name })} onPress={() => setConfirm(true)} style={s.action}>
            <Text style={s.deleteText}>{tx('Sil')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** "Yolcularım" (SAVED-TRAVELLERS-CONTRACT.md 3): list, add, edit, delete saved travellers. */
export default function TravellersScreen() {
  const s = useStyles(makeStyles);
  const { t: tx } = useT();
  const state = useAsync(() => travellersApi.list(), []);
  const [local, setLocal] = useState<Traveller[] | null>(null);
  const [editing, setEditing] = useState<Traveller | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const today = istanbulTodayIso();
  const list = local ?? state.data ?? null;
  const rows = list ? sortTravellers(list) : null;
  const full = (rows?.length ?? 0) >= MAX_TRAVELLERS;

  async function save(input: TravellerInput) {
    setBusy(true); setFormError(null);
    try {
      const cur = list ?? [];
      if (editing && editing !== 'new') {
        const updated = await travellersApi.update(editing.id, input);
        setLocal(cur.map((t) => (t.id === updated.id ? updated : t)));
      } else {
        const created = await travellersApi.create(input);
        setLocal([...cur, created]);
      }
      setEditing(null);
    } catch (e) {
      setFormError(e instanceof ApiError ? travellerErrorText(e) : travellerErrorText(null));
    } finally { setBusy(false); }
  }

  async function remove(id: string) {
    setBusyId(id);
    setRowErrors((c) => ({ ...c, [id]: '' }));
    try {
      await travellersApi.remove(id);
      setLocal((list ?? []).filter((t) => t.id !== id));
    } catch {
      setRowErrors((c) => ({ ...c, [id]: DELETE_FAILED_TEXT }));
    } finally { setBusyId(null); }
  }

  return (
    <StackScreen title={tx(TRAVELLERS_TITLE)}>
      {editing ? (
        <View style={s.card}>
          <Text {...subHeading} style={s.name}>{editing === 'new' ? tx(ADD_TRAVELLER_TEXT) : tx('Yolcuyu düzenle')}</Text>
          <TravellerForm key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? null : editing} busy={busy} error={formError ? tx(formError) : formError}
            onSubmit={(i) => { void save(i); }} onCancel={() => { setEditing(null); setFormError(null); }} />
        </View>
      ) : (
        <>
          <Button title={tx(ADD_TRAVELLER_TEXT)} disabled={full || state.loading || !!state.error} onPress={() => { setFormError(null); setEditing('new'); }} />
          {full ? <Text style={s.line}>{tx(LIMIT_TEXT)}</Text> : null}
        </>
      )}
      <AsyncView<Traveller[]> state={{ ...state, data: rows }} isEmpty={(d) => d.length === 0} emptyText="">
        {(items) => items.map((t) => (
          <TravellerRow key={t.id} t={t} today={today} busy={busyId === t.id} error={rowErrors[t.id] || null}
            onEdit={() => { setFormError(null); setEditing(t); }} onDelete={() => { void remove(t.id); }} />
        ))}
      </AsyncView>
      {!state.loading && !state.error && rows !== null && rows.length === 0 && !editing ? <EmptyNote icon="account-multiple-outline" text={tx(EMPTY_TEXT)} /> : null}
    </StackScreen>
  );
}

const makeStyles = ({ color, type, radius, card }: Theme) => StyleSheet.create({
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  info: { gap: space.xs },
  name: { ...type.titleMd, color: color.onSurface },
  line: { ...type.bodyMd, color: color.onSurfaceVariant },
  err: { ...type.bodyMd, color: color.error },
  confirm: { gap: space.sm },
  confirmText: { ...type.bodyLg, color: color.onSurface },
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: color.surfaceContainer },
  dangerAction: { backgroundColor: color.error },
  busy: { opacity: 0.5 },
  actionText: { ...type.labelLg, color: color.primary },
  deleteText: { ...type.labelLg, color: color.error },
  dangerText: { ...type.labelLg, color: color.onError },
});
