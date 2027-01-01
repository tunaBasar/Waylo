import { cameFromCart, LICENCE_FROM_CART_PATH, licenceWayOut } from '@/features/licence/wayOut';

test('licence refusal offers upload and, with other items, going on without the car', () => {
  const mix = [{ vertical: 'CAR' }, { vertical: 'HOTEL' }];
  expect(licenceWayOut('DRIVER_LICENCE_REQUIRED', mix)).toEqual({ upload: true, dropCar: true });
  expect(licenceWayOut('DRIVER_LICENCE_PENDING', [{ vertical: 'CAR' }])).toEqual({ upload: true, dropCar: false });
  expect(licenceWayOut('HOLD_EXPIRED', mix)).toEqual({ upload: false, dropCar: false });
  expect(cameFromCart(['cart'])).toBe(true);
  expect(LICENCE_FROM_CART_PATH).toBe('/licence?from=cart');
});
