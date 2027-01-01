import { act, fireEvent, render } from '@testing-library/react-native';
import { LegalAcceptBox } from '../src/features/legal/LegalAcceptBox';
import { legalAcceptApi } from '../src/features/legal/api';

// i3 (01.01.2027): "ticked, clicked again (now unticked), Ödeme yap still went through". The box must never report true
// after an untick, and the server must see the untick after the acceptance it withdraws.
jest.mock('expo-secure-store', () => ({}));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('../src/features/legal/api', () => ({ legalAcceptApi: { accept: jest.fn(), withdraw: jest.fn() } }));

const api = legalAcceptApi as unknown as { accept: jest.Mock; withdraw: jest.Mock };

function deferred() {
  let resolve!: (v: unknown) => void;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

beforeEach(() => { api.accept.mockReset(); api.withdraw.mockReset(); });

test('untick while the acceptance is still being saved: stays false, withdraw runs after the accept', async () => {
  const pending = deferred();
  const calls: string[] = [];
  api.accept.mockImplementation(() => { calls.push('accept'); return pending.promise; });
  api.withdraw.mockImplementation(() => { calls.push('withdraw'); return Promise.resolve(); });
  const onChange = jest.fn();
  const view = await render(<LegalAcceptBox orderId="o1" onChange={onChange} />);
  const box = view.getByTestId('legal-accept-box');
  await act(async () => { fireEvent.press(box); });
  await act(async () => { fireEvent.press(box); });
  await act(async () => { pending.resolve({}); await pending.promise; });
  await act(async () => { await Promise.resolve(); });
  expect(onChange).not.toHaveBeenCalledWith(true);
  expect(onChange).toHaveBeenLastCalledWith(false);
  expect(calls).toEqual(['accept', 'withdraw']);
  expect(box.props.accessibilityState.checked).toBe(false);
});

test('tick stores and reports true, untick reports false and withdraws', async () => {
  api.accept.mockResolvedValue({});
  api.withdraw.mockResolvedValue(undefined);
  const onChange = jest.fn();
  const view = await render(<LegalAcceptBox orderId="o1" shareId="s1" onChange={onChange} />);
  const box = view.getByTestId('legal-accept-box');
  await act(async () => { fireEvent.press(box); });
  expect(onChange).toHaveBeenLastCalledWith(true);
  await act(async () => { fireEvent.press(box); });
  expect(onChange).toHaveBeenLastCalledWith(false);
  expect(api.withdraw).toHaveBeenCalledWith('o1', 's1');
});

test('a failed save unticks the box and keeps the payment locked', async () => {
  api.accept.mockRejectedValue(new Error('down'));
  const onChange = jest.fn();
  const view = await render(<LegalAcceptBox orderId="o1" onChange={onChange} />);
  await act(async () => { fireEvent.press(view.getByTestId('legal-accept-box')); });
  expect(onChange).not.toHaveBeenCalledWith(true);
  expect(view.getByTestId('legal-accept-box').props.accessibilityState.checked).toBe(false);
});
