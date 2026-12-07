'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { currentLoginUrl } from '@/lib/surface';
import { addToCart, type CartItem } from '@/lib/cart';

/** "Sepete ekle" next to a direct buy button. `build` is called on click so it always sees the current form values. */
export function AddToCartButton({ build, disabled, onAdded }: { build: () => Omit<CartItem, 'id'> | null; disabled?: boolean; onAdded?: () => void }) {
  const [state, setState] = useState<'idle' | 'added' | 'dup'>('idle');
  const { user, loading } = useAuth();
  const router = useRouter();
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" disabled={disabled}
        onClick={() => {
          if (loading) return; // F78: session not read yet
          if (!user) { router.push(currentLoginUrl()); return; }
          const item = build();
          if (!item) return;
          setState(addToCart(item) ? 'added' : 'dup');
          onAdded?.();
        }}
        className="rounded-lg border border-outline-variant px-4 py-2 text-sm font-medium text-primary disabled:opacity-50">
        Sepete ekle
      </button>
      {state !== 'idle' && (
        <Link href="/cart" className="text-xs text-primary underline">
          {state === 'added' ? 'Sepete eklendi, sepeti aç' : 'Zaten sepette, sepeti aç'}
        </Link>
      )}
    </span>
  );
}
