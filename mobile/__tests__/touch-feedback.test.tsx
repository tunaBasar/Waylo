import { Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Button } from '../src/components/ui';
import { Tap, stateLayerColor } from '../src/components/Tap';
import { ToastProvider, useToast, TOAST_DURATION_MS } from '../src/components/Toast';
import { darkTheme, lightTheme } from '../src/theme/theme';

describe('Tap press feedback', () => {
  it('shows the state layer while pressed and removes it on release', async () => {
    await render(<Tap accessibilityLabel="Satır" onPress={() => {}}><Text>Satır</Text></Tap>);
    expect(screen.queryByTestId('tap-state-layer')).toBeNull();
    await fireEvent(screen.getByLabelText('Satır'), 'pressIn');
    expect(screen.getByTestId('tap-state-layer')).toBeTruthy();
    await fireEvent(screen.getByLabelText('Satır'), 'pressOut');
    expect(screen.queryByTestId('tap-state-layer')).toBeNull();
  });

  it('uses a darker layer on filled colour and a theme layer on surfaces', () => {
    expect(stateLayerColor(lightTheme, 'onColor')).toBe('rgba(0,0,0,0.16)');
    expect(stateLayerColor(lightTheme, 'surface')).not.toBe(stateLayerColor(darkTheme, 'surface'));
    expect(stateLayerColor(lightTheme, 'none')).toBe('transparent');
  });
});

describe('Button', () => {
  it('keeps the old signature working', async () => {
    const onPress = jest.fn();
    await render(<Button title="Devam et" onPress={onPress} />);
    await fireEvent.press(screen.getByLabelText('Devam et'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not fire when disabled', async () => {
    const onPress = jest.fn();
    await render(<Button title="Devam et" onPress={onPress} disabled />);
    await fireEvent.press(screen.getByLabelText('Devam et'));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('shows a spinner and ignores presses while loading', async () => {
    const onPress = jest.fn();
    await render(<Button title="Öde" onPress={onPress} loading />);
    expect(screen.getByLabelText('Yükleniyor')).toBeTruthy();
    expect(screen.getByLabelText('Öde').props.accessibilityState).toMatchObject({ busy: true });
    await fireEvent.press(screen.getByLabelText('Öde'));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('blocks a double press while an async onPress runs', async () => {
    let resolve: () => void = () => {};
    const onPress = jest.fn(() => new Promise<void>((r) => { resolve = r; }));
    await render(<Button title="Sepete ekle" onPress={onPress} />);
    await fireEvent.press(screen.getByLabelText('Sepete ekle'));
    await fireEvent.press(screen.getByLabelText('Sepete ekle'));
    expect(onPress).toHaveBeenCalledTimes(1);
    await act(async () => { resolve(); });
    await fireEvent.press(screen.getByLabelText('Sepete ekle'));
    expect(onPress).toHaveBeenCalledTimes(2);
  });
});

function Trigger({ onAction }: { onAction?: () => void }) {
  const toast = useToast();
  return <Text accessibilityRole="button" onPress={() => toast.show('Sepete eklendi', { actionLabel: 'Sepete git', onAction })}>göster</Text>;
}

describe('Toast', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows the message with its action and hides after 4 s', async () => {
    const onAction = jest.fn();
    await render(<ToastProvider><Trigger onAction={onAction} /></ToastProvider>);
    await fireEvent.press(screen.getByText('göster'));
    expect(screen.getByText('Sepete eklendi')).toBeTruthy();
    expect(TOAST_DURATION_MS).toBe(4000);
    await act(async () => { jest.advanceTimersByTime(TOAST_DURATION_MS + 500); });
    expect(screen.queryByText('Sepete eklendi')).toBeNull();
  });

  it('runs the action and closes', async () => {
    const onAction = jest.fn();
    await render(<ToastProvider><Trigger onAction={onAction} /></ToastProvider>);
    await fireEvent.press(screen.getByText('göster'));
    await fireEvent.press(screen.getByLabelText('Sepete git'));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Sepete eklendi')).toBeNull();
  });
});
