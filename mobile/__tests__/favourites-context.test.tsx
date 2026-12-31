import { useEffect } from 'react';
import { act, create } from 'react-test-renderer';
import { FavouritesProvider, useFavourites } from '@/features/favourites/FavouritesContext';
import { setPendingFavourite } from '@/features/favourites/api';

const mockUser: { current: { id: string } | null } = { current: { id: 'u1' } };
const mockList = jest.fn();
const mockAdd = jest.fn();
const mockRemove = jest.fn();

jest.mock('@/features/auth/AuthContext', () => ({ useAuth: () => ({ user: mockUser.current }) }));
jest.mock('@/api', () => ({
  api: {
    get: (...a: unknown[]) => mockList(...a),
    put: (...a: unknown[]) => mockAdd(...a),
    del: (...a: unknown[]) => mockRemove(...a),
  },
}));

let ctx: ReturnType<typeof useFavourites>;
function Probe() {
  const value = useFavourites();
  useEffect(() => { ctx = value; });
  return null;
}
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

async function mount() {
  let r!: ReturnType<typeof create>;
  await act(async () => { r = create(<FavouritesProvider><Probe /></FavouritesProvider>); });
  await flush();
  return r;
}

beforeEach(() => {
  mockUser.current = { id: 'u1' };
  mockList.mockReset().mockResolvedValue([{ hotelId: 'a', createdAt: 'x' }]);
  mockAdd.mockReset().mockResolvedValue(undefined);
  mockRemove.mockReset().mockResolvedValue(undefined);
});

test('loads the favourites after login', async () => {
  await mount();
  expect(ctx.ids).toEqual(['a']);
  expect(ctx.isFavourite('a')).toBe(true);
});

test('guest has no favourites and does not call the API', async () => {
  mockUser.current = null;
  await mount();
  expect(ctx.ids).toEqual([]);
  expect(mockList).not.toHaveBeenCalled();
});

test('toggle adds optimistically and removes', async () => {
  await mount();
  await act(async () => { await ctx.toggle('b'); });
  expect(mockAdd).toHaveBeenCalledWith('/api/favourites/hotels/b');
  expect(ctx.ids).toEqual(['b', 'a']);
  await act(async () => { await ctx.toggle('a'); });
  expect(mockRemove).toHaveBeenCalledWith('/api/favourites/hotels/a');
  expect(ctx.ids).toEqual(['b']);
});

test('failed toggle rolls back and sets a short error', async () => {
  await mount();
  mockAdd.mockRejectedValueOnce({ status: 500 });
  await act(async () => { await ctx.toggle('b'); });
  expect(ctx.ids).toEqual(['a']);
  expect(ctx.error).toBe('Favorilere eklenemedi.');
});

test('pending favourite is applied after the login detour', async () => {
  setPendingFavourite('z');
  await mount();
  await flush();
  expect(mockAdd).toHaveBeenCalledWith('/api/favourites/hotels/z');
  expect(ctx.ids).toEqual(['z', 'a']);
});
