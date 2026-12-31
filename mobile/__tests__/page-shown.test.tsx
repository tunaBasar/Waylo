import { render } from '@testing-library/react-native';
import { usePageShown } from '../src/features/usePageShown';

// The focus effect stands in for a return to the screen: each run of it is one "shown again".
let mockFocus: (() => void) | null = null;
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (cb: () => void) => { mockFocus = cb; useEffect(cb, [cb]); } };
});

function Harness({ reset }: { reset: () => void }) {
  usePageShown(reset);
  return null;
}

describe('usePageShown', () => {
  it('runs the reset on the first focus and on every return, always the latest one', async () => {
    const first = jest.fn();
    const { rerender } = await render(<Harness reset={first} />);
    expect(first).toHaveBeenCalledTimes(1);
    const latest = jest.fn();
    await rerender(<Harness reset={latest} />);
    expect(latest).not.toHaveBeenCalled(); // a re-render is no return to the screen
    mockFocus!();
    expect(latest).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
  });
});
