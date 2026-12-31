import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useAsync } from '../src/features/useAsync';

// Live 31.12: after "Servis şu an yanıt vermiyor" the same flight query must search again. The flights tab adds a
// run counter, bumped by every "Ara", to the query deps; reload() is the error box's "Tekrar dene".
test('the same query runs again when the search run grows, and reload repeats it', async () => {
  let calls = 0;
  const fn = jest.fn(() => { calls += 1; return calls === 1 ? Promise.reject(new Error('Servis şu an yanıt vermiyor')) : Promise.resolve(['ok']); });
  const { result, rerender } = await renderHook(({ run }: { run: number }) => useAsync(fn, ['IST', 'ADB', '2027-01-10', run]), { initialProps: { run: 1 } });
  await waitFor(() => expect(result.current.error).toBe('Servis şu an yanıt vermiyor'));
  await rerender({ run: 1 });
  expect(fn).toHaveBeenCalledTimes(1);
  await rerender({ run: 2 });
  await waitFor(() => expect(result.current.data).toEqual(['ok']));
  expect(fn).toHaveBeenCalledTimes(2);
  await act(async () => result.current.reload());
  await waitFor(() => expect(fn).toHaveBeenCalledTimes(3));
});
