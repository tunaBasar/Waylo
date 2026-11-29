import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAsync } from '@/features/useAsync';
import { licenceApi } from './api';

/** Own licence (null = none uploaded), reloaded whenever the screen regains focus. */
export function useLicence(enabled = true) {
  const state = useAsync(() => licenceApi.get(), [], enabled);
  const { reload } = state;
  useFocusEffect(useCallback(() => { if (enabled) reload(); }, [enabled, reload]));
  return state;
}
