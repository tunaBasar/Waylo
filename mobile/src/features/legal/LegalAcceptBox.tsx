/** DECISIONS-3112 6.3/6.4 in the app: the box before paying and the seller box, same behaviour as the web components. */
import { useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { Pressable } from '@/components/Tap';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { legalAcceptApi } from './api';
import { useT } from '@/i18n/LanguageContext';
import { sellerFacts, type SellerFacts, type SellerItem } from './sellerFacts';
import { CarPriceLines } from '@/features/cars/CarPriceLines';
import { fillCompanyKnown } from './legalCompany';
import {
  LEGAL_ACCEPT_SAVE_ERROR, LEGAL_ACCEPT_SAVING, LEGAL_ACCEPT_SHARE_TEXT, LEGAL_TURKISH_BINDING_NOTE, legalAcceptTexts, WAYLO_ROLE_TEXT, sellerBoxLines,
} from './legalTexts';

/** Never preticked. Ticking stores the acceptance (channel APP) and only then reports true. In a split each payer ticks his share. */
export function LegalAcceptBox({ orderId, shareId, verticals = [], onChange, focusRef }: { orderId: string; shareId?: string | null; onChange: (accepted: boolean) => void;
  /** the order's item verticals: a tour names the package tour documents (the server stores the same list) */
  verticals?: readonly string[];
  /** i3: the parent moves the screen reader here when the box is missing (lane fiyat) */
  focusRef?: Ref<ComponentRef<typeof View>> }) {
  const docs = legalAcceptTexts(verticals);
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const router = useRouter();
  const { t } = useT();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // i3 (01.01.2027), as the web box: only the newest tap counts, the server sees the taps in order, a fresh box reports false
  const seq = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const queue = <T,>(call: () => Promise<T>): Promise<T> => {
    const p = chain.current.catch(() => undefined).then(call);
    chain.current = p;
    return p;
  };
  const report = useRef(onChange);
  useEffect(() => { report.current = onChange; });
  useEffect(() => { report.current(false); }, [orderId, shareId]);

  const toggle = async () => {
    const mine = ++seq.current;
    setError(null);
    if (checked) {
      setChecked(false);
      report.current(false);
      queue(() => legalAcceptApi.withdraw(orderId, shareId)).catch(() => { /* the button stays locked; a new tick stores again */ });
      return;
    }
    setChecked(true);
    report.current(false);
    setBusy(true);
    try {
      await queue(() => legalAcceptApi.accept(orderId, shareId));
      if (mine !== seq.current) return;
      report.current(true);
    } catch {
      if (mine !== seq.current) return;
      setChecked(false);
      report.current(false);
      setError(t(LEGAL_ACCEPT_SAVE_ERROR));
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  };

  return (
    <View style={s.box} testID="legal-accept">
      <Pressable ref={focusRef} accessibilityRole="checkbox" accessibilityState={{ checked, busy }} accessibilityLabel={t(docs.text)}
        onPress={() => void toggle()} style={s.check} testID="legal-accept-box">
        <MaterialCommunityIcons name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24}
          color={checked ? color.primary : color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
        <Text style={s.text}>{t(docs.text)}</Text>
      </Pressable>
      <Pressable accessibilityRole="link" accessibilityLabel={t(docs.link)} onPress={() => router.push(`/sozlesme/${encodeURIComponent(orderId)}` as Href)} style={s.link}
        testID="legal-accept-link">
        <Text style={s.linkText}>{t(docs.link)}</Text>
      </Pressable>
      {shareId ? <Text style={s.muted}>{t(LEGAL_ACCEPT_SHARE_TEXT)}</Text> : null}
      {busy ? <Text style={s.muted} accessibilityLiveRegion="polite">{t(LEGAL_ACCEPT_SAVING)}</Text> : null}
      {error ? <Text style={s.error} accessibilityLiveRegion="assertive">{error}</Text> : null}
    </View>
  );
}

/** 6.5: who provides and who sells one item; unknown values say "eklenecek". */
export function SellerBox({ vertical, provider, licence, supplier }: { vertical: string; provider?: string | null; licence?: string | null; supplier?: string | null }) {
  const s = useStyles(makeStyles);
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  return (
    <View style={s.seller} testID="seller-box">
      <Pressable accessibilityRole="button" accessibilityLabel={t('Satıcı ve hizmet sağlayıcı')} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={s.link}>
        <Text style={s.sellerTitle}>{t('Satıcı ve hizmet sağlayıcı')}</Text>
      </Pressable>
      {open ? (
        <View style={s.sellerBody}>
          {lang !== 'tr' ? <Text style={s.muted} testID="legal-binding-note">{t(LEGAL_TURKISH_BINDING_NOTE)}</Text> : null}
          {sellerBoxLines({ vertical, provider, licence, supplier }, t).map((l) => ({ ...l, shown: fillCompanyKnown(l.value) })).filter((l) => l.shown).map((l) => (
            <Text key={l.label} style={s.muted}>{`${l.label}: ${l.shown}`}</Text>
          ))}
          <Text style={s.muted}>{t(WAYLO_ROLE_TEXT)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  box: { backgroundColor: color.surfaceContainer, borderRadius: radius.md, padding: space.md, gap: space.xs },
  check: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.md },
  text: { ...type.bodyMd, color: color.onSurface, flex: 1 },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  linkText: { ...type.labelLg, color: color.primary, textDecorationLine: 'underline' },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant },
  error: { ...type.bodyMd, color: color.error },
  seller: { borderRadius: radius.md, backgroundColor: color.surfaceLowest, paddingHorizontal: space.md },
  sellerTitle: { ...type.labelLg, color: color.onSurface },
  sellerBody: { gap: space.xs, paddingBottom: space.md },
});

/** 6.5: the seller box of one order item, provider resolved from the hotel, bus or car API (best effort, as web OrderItemSeller). */
export function OrderItemSellerBox({ item }: { item: SellerItem }) {
  const { t: tSeller } = useT();
  const [facts, setFacts] = useState<SellerFacts | null>(null);
  const { id, vertical, hotelId, fulfillmentRef } = item;
  const airline = item.flight?.airline ?? null;
  const supplier = item.flight?.supplier ?? null;
  useEffect(() => {
    let alive = true;
    sellerFacts([{ id, vertical, hotelId, fulfillmentRef, agencyName: item.agencyName, tursabNumber: item.tursabNumber, flight: { airline, supplier } }], undefined, tSeller)
      .then((r) => { if (alive) setFacts(r[id] ?? null); })
      .catch(() => { if (alive) setFacts(null); });
    return () => { alive = false; };
  }, [id, vertical, hotelId, fulfillmentRef, airline, supplier]);
  return (
    <>
      {facts?.carPrice ? <CarPriceLines lines={facts.carPrice.priceLines} dailyRate={facts.carPrice.dailyRate} currency={facts.carPrice.currency} /> : null}
      <SellerBox vertical={vertical} provider={facts?.provider} licence={facts?.licence} supplier={supplier} />
    </>
  );
}
