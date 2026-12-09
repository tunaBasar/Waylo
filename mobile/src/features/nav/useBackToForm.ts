import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler } from 'react-native';

/**
 * Android donanım geri tuşu, sonuç görünümü aynı rotada açıkken uygulamadan
 * çıkmak yerine başlıktaki geri ile aynı işi yapsın. `active` false iken
 * dinleyici yoktur (varsayılan davranış).
 */
export function useBackToForm(active: boolean, onBack: () => void): void {
  useFocusEffect(
    useCallback(() => {
      if (!active) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        onBack();
        return true;
      });
      return () => sub.remove();
    }, [active, onBack]),
  );
}
