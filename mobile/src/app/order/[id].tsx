import { Redirect, useLocalSearchParams, type Href } from 'expo-router';

/** Deep link / notification target: forwards to the order screen inside the orders tab. */
export default function OrderRedirect() {
  const { id, yeni } = useLocalSearchParams<{ id: string; yeni?: string }>();
  return <Redirect href={`/orders/${encodeURIComponent(String(id))}${yeni ? `?yeni=${yeni}` : ''}` as Href} />;
}
