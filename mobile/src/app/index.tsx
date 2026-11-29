import { Redirect, type Href } from 'expo-router';

/** The app opens on the guided trip planner; guests browse every catalog step, account pages ask for login. */
export default function Index() {
  return <Redirect href={'/(tabs)/plan' as Href} />;
}
