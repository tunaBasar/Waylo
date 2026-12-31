/**
 * Seat picks and passenger cards kept in memory only across the login detour (features/formDraft): never persisted,
 * taken once by the user who signed in, dropped on logout, for another user and once the trip is in the cart.
 */
import type { Picked } from '@/features/bus/seats';
import { dropFormDraft, formDraftKey, saveFormDraft, takeFormDraft } from '@/features/formDraft';

const keyOf = (tripKey: string) => formDraftKey('bus', tripKey, '');

export const saveBusDraft = (tripKey: string, picked: Picked[]) => { if (picked.length) saveFormDraft(keyOf(tripKey), picked.map((p) => ({ ...p })), null); };
export const takeBusDraft = (tripKey: string, userId: string | null): Picked[] | null => takeFormDraft<Picked[]>(keyOf(tripKey), userId);
export const dropBusDraft = (tripKey?: string) => dropFormDraft(tripKey === undefined ? undefined : keyOf(tripKey));
export const clearBusDrafts = () => dropFormDraft();
