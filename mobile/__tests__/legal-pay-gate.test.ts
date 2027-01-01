import { AccessibilityInfo } from 'react-native';
import { announceLegalMissing, legalBoxId, legalGate } from '@/features/legal/payGate';

test('pay press with the box unticked says why and stops; ticked goes on', () => {
  const onMissing = jest.fn();
  expect(legalGate(false, onMissing)).toBe(false);
  expect(onMissing).toHaveBeenCalledTimes(1);
  expect(legalGate(true, onMissing)).toBe(true);
  expect(onMissing).toHaveBeenCalledTimes(1);
  expect(legalBoxId('o1', 's2')).toBe('legal-accept-s2');
  const spy = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  announceLegalMissing('Onay gerekli');
  expect(spy).toHaveBeenCalledWith('Onay gerekli');
});
