'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { currentLoginUrl } from '@/lib/surface';
import { addToCart, loadCart, CART_MAX_ITEMS, type CartItem } from '@/lib/cart';
import { addedMessage, canStartAdd, notAddedMessage } from '@/lib/cart-add';
import { cartItemDisplay } from '@/lib/cart-display';
import { useToast } from '@/components/Toast';
import { useT } from '@/lib/i18n-context';
import { usePageShown } from '@/lib/use-page-shown';

/** Shared look of the primary buttons: visible pressed tone and keyboard focus ring. */
export const PRIMARY_BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-on-primary '
  + 'transition-colors transition-transform hover:brightness-110 active:scale-[0.98] active:brightness-75 '
  + 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50';

/** Secondary (outline) look for the direct buy buttons next to the primary "Sepete ekle". */
export const OUTLINE_BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-primary bg-transparent px-5 py-2 text-sm font-semibold text-primary '
  + 'transition-colors transition-transform hover:bg-primary/10 active:scale-[0.98] active:bg-primary/20 '
  + 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50';

/**
 * Primary "Sepete ekle" button. `build` is called on click so it always sees the current form values.
 * While the add runs it shows a spinner and ignores further presses. Success opens the cart with a toast,
 * a refusal (duplicate, full cart) shows the reason in a toast and stays on the page.
 */
export function AddToCartButton({ build, disabled, onAdded, onGuest, className, next = '/cart', label, ariaLabel }: {
  build: () => Omit<CartItem, 'id'> | null;
  /** Called right before a guest is sent to sign in, so the page can keep its typed form (lib/form-draft). */
  onGuest?: () => void;
  disabled?: boolean;
  onAdded?: () => void;
  className?: string;
  /** Page opened after a successful add (default: the cart). */
  next?: string;
  /** Button text, already translated (default t("Sepete ekle"); round trip outbound: "Sepete ekle ve dönüşü seç"). */
  label?: string;
  /** Screen reader name when the text alone does not say what is added (a car card: "Sepete ekle: Renault Clio, Lacivert Rent"). */
  ariaLabel?: string;
}) {
  const [running, setRunning] = useState(false);
  const inFlight = useRef(false);
  usePageShown(() => { inFlight.current = false; setRunning(false); });
  const { user, loading } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const { t } = useT();

  function add() {
    if (loading) return; // F78: session not read yet
    if (!canStartAdd(inFlight.current, disabled)) return;
    if (!user) { onGuest?.(); router.push(currentLoginUrl()); return; }
    inFlight.current = true;
    setRunning(true);
    try {
      const item = build();
      if (!item) { inFlight.current = false; setRunning(false); return; }
      if (addToCart(item)) {
        toast.success(addedMessage(cartItemDisplay(item, t).title, t));
        onAdded?.();
        router.push(next); // busy until the page is hidden, free again when it is shown (usePageShown)
        return;
      }
      toast.warning(notAddedMessage(loadCart().length, CART_MAX_ITEMS, t));
    } catch {
      toast.error(t('Ürün sepete eklenemedi. Lütfen tekrar deneyin.'));
    }
    inFlight.current = false;
    setRunning(false);
  }

  return (
    <button type="button" onClick={add} disabled={disabled || running} aria-busy={running} aria-label={ariaLabel}
      className={className ?? PRIMARY_BUTTON}>
      {running && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-on-primary/30 border-t-on-primary" />}
      {running ? t('Ekleniyor...') : (label ?? t('Sepete ekle'))}
    </button>
  );
}
