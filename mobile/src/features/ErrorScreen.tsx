import { useEffect, useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, findNodeHandle, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useT } from '@/i18n/LanguageContext';
import { errorCode } from './errorCode';

/**
 * expo-router ErrorBoundary of the app (exported by app/_layout.tsx): a crashed screen shows this instead of the English
 * default "Something went wrong": Turkish (or English) words, "Tekrar dene", a way home and to Seyahatlerim, and a short
 * error code for the support. Plain colours: the theme provider may be what crashed.
 */
export function ErrorScreen({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const { t } = useT();
  const router = useRouter();
  const title = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => {
    const node = title.current ? findNodeHandle(title.current) : null;
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  }, []);
  return (
    <View style={s.wrap} accessibilityRole="alert" testID="error-screen">
      <Text ref={title} accessibilityRole="header" style={s.title}>{t('Bu ekran açılamadı.')}</Text>
      <Text style={s.body}>{t('Bir işlem yapıyorduysanız sonucunu Seyahatlerim sayfasında görebilirsiniz. Lütfen işlemi tekrarlamadan önce oraya bakın.')}</Text>
      <Pressable accessibilityRole="button" onPress={() => { void retry(); }} style={[s.btn, s.primary]}>
        <Text style={s.primaryText}>{t('Tekrar dene')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.replace('/hotels' as Href)} style={s.btn}>
        <Text style={s.text}>{t('Ana sayfa')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.replace('/orders' as Href)} style={s.btn}>
        <Text style={s.text}>{t('Seyahatlerim')}</Text>
      </Pressable>
      <Text style={s.code}>{t('Hata kodu: {code}', { code: errorCode(error) })}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', padding: 24, gap: 12, backgroundColor: '#f6f7f9' },
  title: { fontSize: 22, fontWeight: '700', color: '#1b1f24', textAlign: 'center' },
  body: { fontSize: 15, color: '#444c56', textAlign: 'center' },
  btn: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: '#c4c9d0', alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: '#006a6a', borderColor: '#006a6a' },
  primaryText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  text: { color: '#1b1f24', fontWeight: '600', fontSize: 15 },
  code: { fontSize: 12, color: '#5b636d', textAlign: 'center' },
});
