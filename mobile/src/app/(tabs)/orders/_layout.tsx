import { Stack } from 'expo-router';

/** The orders tab has its own stack so the bottom bar stays visible on the order detail. */
export default function OrdersLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
