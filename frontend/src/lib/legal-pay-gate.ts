/**
 * Persona i2: the pay button was dead until the documents box was ticked and nothing said why. The button stays pressable;
 * a press with the box unticked names what is missing (the box's own "required" text) and moves the focus to the box.
 * Twin of mobile/src/features/legal/payGate.ts. Pure apart from `focusLegalBox`.
 */

/** The id LegalAcceptBox gives its checkbox. */
export const legalBoxId = (orderId: string, shareId?: string | null): string => `legal-accept-${shareId ?? orderId}`;

/** True when the payment may start; else calls `onMissing` (show the reason, move the focus) and returns false. */
export function legalGate(accepted: boolean, onMissing: () => void): boolean {
  if (accepted) return true;
  onMissing();
  return false;
}

/** Focus and scroll the checkbox, so a screen reader reads the box next. */
export function focusLegalBox(orderId: string, shareId?: string | null): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(legalBoxId(orderId, shareId));
  if (!el) return;
  el.focus();
  el.scrollIntoView?.({ block: 'center' });
}
