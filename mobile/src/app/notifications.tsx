import { Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { useRouter, type Href } from 'expo-router';
import { notificationsApi, type AppNotification } from '@/features/notifications/api';
import { notificationHref, notificationTarget } from '@/features/notifications/target';
import { useAsync } from '@/features/useAsync';
import { AsyncView } from '@/components/ui';
import { StackScreen, useAccountStyles, Icon, Section } from '@/features/account/AccountUi';
import { useT } from '@/i18n/LanguageContext';

export default function Notifications() {
  const state = useAsync(() => notificationsApi.mine(), []);
  const accountStyles = useAccountStyles();
  const router = useRouter();
  const { t, locale } = useT();
  return (
    <StackScreen title={t('Bildirimler')}>
      <AsyncView<AppNotification[]> state={state} isEmpty={(d) => d.length === 0} emptyText={t('Bildiriminiz yok.')}>
        {(list) => list.map((n) => {
          const target = notificationTarget(n);
          const href = target ? notificationHref(target) : null;
          return (
          <Section key={n.id}>
            <Pressable accessibilityRole={href ? 'button' : 'text'} accessibilityLabel={n.subject || n.type} disabled={!href}
              onPress={() => { if (href) router.push(href as Href); }} style={{ flexDirection: 'row', gap: 12, minHeight: 44 }}>
              <Icon name="bell-outline" />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={accountStyles.strong}>{n.subject || n.type}</Text>
                <Text style={accountStyles.body}>{n.body}</Text>
                <Text style={accountStyles.meta}>{new Date(n.createdAt).toLocaleString(locale, { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>
              </View>
            </Pressable>
          </Section>
          );
        })}
      </AsyncView>
    </StackScreen>
  );
}
