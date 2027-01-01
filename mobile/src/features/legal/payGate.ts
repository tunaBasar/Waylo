/**
 * Persona i2: the pay button was dead until the documents box was ticked and nothing said why. The button stays pressable;
 * a press with the box unticked names what is missing (the box's own "required" text) and the screen reader hears it.
 * Twin of frontend/src/lib/legal-pay-gate.ts. Pure apart from `announceLegalMissing`.
 */
import { AccessibilityInfo } from 'react-native';

/** The id the web LegalAcceptBox gives its checkbox (kept for the twin). */
export const legalBoxId = (orderId: string, shareId?: string | null): string => `legal-accept-${shareId ?? orderId}`;

/** True when the payment may start; else calls `onMissing` (show the reason, announce it) and returns false. */
export function legalGate(accepted: boolean, onMissing: () => void): boolean {
  if (accepted) return true;
  onMissing();
  return false;
}

/** The app cannot move the focus into the box from outside, so the reason is announced at once. */
export function announceLegalMissing(text: string): void {
  AccessibilityInfo.announceForAccessibility?.(text);
}
