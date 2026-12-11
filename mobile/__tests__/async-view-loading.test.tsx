import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { AsyncView } from '../src/components/ui';

// P5 note (11.12): Keşfet search results showed the generic spinner while the landing used skeleton cards; AsyncView
// now takes a loadingView with the list's own shape and keeps the spinner as the default.
const loading = { loading: true, error: null, offline: false, data: null, reload: () => {} } as never;

test('a loadingView replaces the spinner while loading', async () => {
  await render(
    <AsyncView<string[]> state={loading} emptyText="Yok" loadingView={<Text accessibilityLabel="Oteller yükleniyor">iskelet</Text>}>
      {(d) => <Text>{d.join(',')}</Text>}
    </AsyncView>,
  );
  expect(screen.getByLabelText('Oteller yükleniyor')).toBeTruthy();
  expect(screen.queryByLabelText('Yükleniyor')).toBeNull();
});

test('without a loadingView the spinner stays', async () => {
  await render(
    <AsyncView<string[]> state={loading} emptyText="Yok">
      {(d) => <Text>{d.join(',')}</Text>}
    </AsyncView>,
  );
  expect(screen.getByLabelText('Yükleniyor')).toBeTruthy();
});
