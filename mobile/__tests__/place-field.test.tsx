import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { PlaceField, SUGGEST_DEBOUNCE_MS } from '../src/components/PlaceField';
import type { Suggestion } from '../src/features/places/fold';

const IST = { key: 'ist', title: 'İstanbul', subtitle: 'Türkiye' } as unknown as Suggestion;

function Harness({ onSelect, fetch }: { onSelect: (s: Suggestion) => void; fetch: (q: string) => Promise<Suggestion[]> }) {
  const [value, setValue] = useState('');
  const [sel, setSel] = useState<Suggestion | null>(null);
  return (
    <PlaceField label="Nereden?" placeholder="Şehir yazın" required value={value} selected={sel}
      onChangeText={(t) => { setValue(t); setSel(null); }} fetchSuggestions={fetch}
      onSelect={(s) => { setValue(s.title); setSel(s); onSelect(s); }} />
  );
}

describe('PlaceField full-screen picker', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('opens a search page, lists results and selects on the first tap', async () => {
    const onSelect = jest.fn();
    const fetch = jest.fn(async () => [IST]);
    await render(<Harness onSelect={onSelect} fetch={fetch} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Nereden?' }));
    const input = screen.getByPlaceholderText('Şehir yazın');
    expect(input.props.autoCorrect).toBe(false);
    expect(input.props.spellCheck).toBe(false);
    expect(input.props.autoComplete).toBe('off');
    await fireEvent.changeText(input, 'ist');
    await act(async () => { jest.advanceTimersByTime(SUGGEST_DEBOUNCE_MS + 10); });
    expect(fetch).toHaveBeenCalledWith('ist');
    await fireEvent.press(screen.getByLabelText('İstanbul, Türkiye'));
    expect(onSelect).toHaveBeenCalledWith(IST);
    expect(screen.getByRole('button', { name: 'Nereden?: İstanbul' })).toBeTruthy();
  });

  it('keeps the search box uncontrolled and clears it through the parent', async () => {
    await render(<Harness onSelect={jest.fn()} fetch={async () => []} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Nereden?' }));
    const input = screen.getByPlaceholderText('Şehir yazın');
    expect(input.props.value).toBeUndefined();
    await fireEvent.changeText(input, 'ant');
    await fireEvent.press(screen.getByLabelText('Aramayı temizle'));
    expect(screen.queryByLabelText('Aramayı temizle')).toBeNull();
  });

  it('closes without selecting from the back button', async () => {
    const onSelect = jest.fn();
    await render(<Harness onSelect={onSelect} fetch={async () => []} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Nereden?' }));
    await fireEvent.press(screen.getByLabelText('Kapat'));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Kapat')).toBeNull();
  });
});
