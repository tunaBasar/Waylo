// TRIP-BUDGET-CONTRACT (D141) section 3: exact dates, the party of the home planner, origin and a total budget, then the
// honest list; a line opens the existing plan with hotel, dates, party and transport filled. Twin of the web TripIdeasPanel.
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Pressable } from '@/components/Tap';
import { Stepper } from '@/components/Stepper';
import { PLAN_MAX_ADULTS, PLAN_MIN_ADULTS } from '@/features/plan/plan';
import { PlaceField } from '@/components/PlaceField';
import { DateField } from '@/components/DateField';
import { Button, ErrorBanner } from '@/components/ui';
import { api } from '@/api';
import { hotelCitySuggestions } from '@/features/places/api';
import { resolvePlace, type Suggestion } from '@/features/places/fold';
import { addDays, isoDate, istanbulToday, istanbulTodayIso } from '@/features/dates';
import { usePlan } from '@/features/plan/PlanContext';
import { ideaLines, missingText, planFromIdea, tripIdeasError, tripIdeasQuery, tripPlanPath, type TripIdea, type TripIdeasAnswer, type TripIdeasInput } from '@/features/plan/tripIdeas';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';
import { MIN_TOUCH, space } from '@/theme/theme';

export function TripIdeasPanel({ adults, childAges, infantAges, onAdultsChange }: { adults: number; childAges: number[]; infantAges: number[]; onAdultsChange: (n: number) => void }) {
  const { t, lang } = useT();
  const { color, type } = useTheme();
  const router = useRouter();
  const plan = usePlan();
  const [origin, setOrigin] = useState('');
  const [originSel, setOriginSel] = useState<Suggestion | null>(null);
  const [checkIn, setCheckIn] = useState<Date>(() => addDays(istanbulToday(), 7));
  const [checkOut, setCheckOut] = useState<Date>(() => addDays(istanbulToday(), 11));
  const [budget, setBudget] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<TripIdeasAnswer | null>(null);
  const [asked, setAsked] = useState<TripIdeasInput | null>(null);

  async function ask() {
    const pick = origin.trim() ? await resolvePlace(origin, originSel, (q) => hotelCitySuggestions(q, t)) : null;
    const input: TripIdeasInput = { origin: pick?.value ?? '', checkIn: isoDate(checkIn), checkOut: isoDate(checkOut), adults, childAges, infantAges,
      budget: budget.trim() ? Number(budget.replace(/\D/g, '')) || null : null };
    const bad = tripIdeasError(input, istanbulTodayIso());
    if (bad) { setError(t(bad)); return; }
    setError(null); setBusy(true);
    try {
      setAnswer(await api.get<TripIdeasAnswer>(`/api/trip-ideas?${tripIdeasQuery(input)}`)); setAsked(input);
    } catch {
      setAnswer(null); setError(t('Oteller şu an alınamadı, lütfen tekrar deneyin.'));
    } finally { setBusy(false); }
  }

  function open(i: TripIdea) {
    if (!asked) return;
    const p = planFromIdea(i, asked);
    plan.startPlan(p.city, p.adults, p.from, null, { childAges: p.childAges, infantAges: p.infantAges });
    plan.setStay({ hotel: p.hotel, checkIn: p.checkIn, checkOut: p.checkOut, adults: p.adults, childAges: p.childAges, infantAges: p.infantAges });
    if (p.transport) plan.setTransport(p.transport);
    plan.setBudget(p.budget ?? null);
    router.push(tripPlanPath(i) as Href);
  }

  const muted = [type.bodyMd, { color: color.onSurfaceVariant }];
  return (
    <View style={{ gap: space.md, marginTop: space.lg }}>
      <Text accessibilityRole="header" style={[type.titleMd, { color: color.onSurface }]}>{t('Tarihim ve bütçem belli, nereye gidebilirim?')}</Text>
      <PlaceField label={t('Nereden yola çıkıyorsunuz?')} placeholder={t('Şehir yazın ve listeden seçin')} value={origin} selected={originSel}
        fetchSuggestions={(q) => hotelCitySuggestions(q, t)}
        onChangeText={(text) => { setOrigin(text); setOriginSel(null); }} onSelect={(s) => { setOriginSel(s); setOrigin(s.title); }} />
      <DateField label={t('Giriş')} value={checkIn} minimumDate={istanbulToday()} onChange={(d) => { setCheckIn(d); if (d >= checkOut) setCheckOut(addDays(d, 1)); }} />
      <DateField label={t('Çıkış')} value={checkOut} minimumDate={addDays(checkIn, 1)} onChange={setCheckOut} />
      {/* z4: the party is asked here too (shared with the form above), a lone traveller sees it next to the budget */}
      <Stepper label={t('Yetişkin')} value={adults} min={Math.max(PLAN_MIN_ADULTS, infantAges.length)} max={PLAN_MAX_ADULTS} onChange={onAdultsChange} />
      {childAges.length + infantAges.length > 0 ? <Text style={muted}>{t('Çocuklar yukarıdaki kişi seçiminden gelir.')}</Text> : null}
      <View>
        <Text style={muted}>{t('Toplam bütçe (TL, herkes için, vergiler dahil)')}</Text>
        <TextInput keyboardType="number-pad" value={budget} onChangeText={setBudget} placeholder="6000" placeholderTextColor={color.onSurfaceVariant}
          accessibilityLabel={t('Toplam bütçe (TL, herkes için, vergiler dahil)')}
          style={[type.bodyLg, { minHeight: MIN_TOUCH, borderWidth: 1, borderColor: color.outlineVariant, borderRadius: 12, paddingHorizontal: space.md, color: color.onSurface }]} />
      </View>
      <ErrorBanner message={error} />
      <Button title={busy ? t('Aranıyor…') : t('Nereye gidebilirim?')} onPress={() => { if (!busy) void ask(); }} />
      {answer ? (
        <View style={{ gap: space.sm }} accessibilityLiveRegion="polite">
          {missingText(answer.missing, t).map((m) => <Text key={m} style={muted}>{m}</Text>)}
          {answer.items.length === 0 ? <Text style={muted}>{t('Bu tarihlerde boş odası olan otel bulunamadı.')}</Text> : null}
          {answer.items.map((i) => {
            const l = ideaLines(i, t, lang === 'tr' ? 'tr' : 'en');
            return (
              <Pressable key={i.city} accessibilityRole="button" onPress={() => open(i)}
                style={{ minHeight: MIN_TOUCH, borderWidth: 1, borderColor: color.outlineVariant, borderRadius: 12, padding: space.md, gap: 2, alignItems: 'stretch' }}>
                <Text style={[type.bodyMd, { color: color.onSurface, fontWeight: '600' }]}>{l.main}</Text>
                {l.other ? <Text style={muted}>{l.other}</Text> : null}
                {l.late ? <Text style={muted}>{l.late}</Text> : null}
                {!i.fitsBudget ? <Text style={[type.bodyMd, { color: color.error, fontWeight: '600' }]}>{t('bütçenizi aşıyor')}</Text> : null}
              </Pressable>
            );
          })}
          {answer.items.length > 0 ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Fiyatlar şu an için, sepette yeniden hesaplanır.')}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}
