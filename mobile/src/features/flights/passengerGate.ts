/**
 * Dead buttons (hog 01.01, after o3): "Sepete ekle" on the flight page stays pressable; a press names the first missing
 * thing of the passenger cards in screen order. Pure, unit tested.
 */
import { trT, type TFn } from '@/i18n/i18n';
import { identityError } from '@/features/bus/identity';
import { passengerTitle } from './extras';
import { DUPLICATE_IDENTITY_TEXT, duplicatePassengerIndex, type FlightPassengerForm } from './passengers';

export function firstPassengerProblem(list: FlightPassengerForm[], t: TFn = trT): string | null {
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p.firstName.trim() || !p.lastName.trim()) return `${passengerTitle(i, t)}: ${t('adı ve soyadı yazın.')}`;
    const err = identityError(p);
    if (err) return `${passengerTitle(i, t)}: ${t(err)}`;
  }
  return duplicatePassengerIndex(list) >= 0 ? t(DUPLICATE_IDENTITY_TEXT) : null;
}
