import { render } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import { useBackToForm } from '../src/features/nav/useBackToForm';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (cb: () => void | (() => void)) => useEffect(cb, [cb]) };
});

function Harness({ active, onBack }: { active: boolean; onBack: () => void }) {
  useBackToForm(active, onBack);
  return null;
}

describe('useBackToForm', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sonuçlar görünürken geri tuşunu yakalar ve true döner', async () => {
    const remove = jest.fn();
    const add = jest.spyOn(BackHandler, 'addEventListener').mockReturnValue({ remove });
    const onBack = jest.fn();
    const view = await render(<Harness active onBack={onBack} />);
    expect(add).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function));
    const handler = add.mock.calls[0][1] as () => boolean;
    expect(handler()).toBe(true);
    expect(onBack).toHaveBeenCalledTimes(1);
    await view.unmount();
    expect(remove).toHaveBeenCalled();
  });

  it('active değişince dinleyiciyi kaldırır (sefer detayı kapanınca)', async () => {
    const remove = jest.fn();
    const add = jest.spyOn(BackHandler, 'addEventListener').mockReturnValue({ remove });
    const view = await render(<Harness active onBack={jest.fn()} />);
    expect(add).toHaveBeenCalledTimes(1);
    await view.rerender(<Harness active={false} onBack={jest.fn()} />);
    expect(remove).toHaveBeenCalled();
  });

  it('form görünürken dinleyici eklemez', async () => {
    const add = jest.spyOn(BackHandler, 'addEventListener');
    await render(<Harness active={false} onBack={jest.fn()} />);
    expect(add).not.toHaveBeenCalled();
  });
});
