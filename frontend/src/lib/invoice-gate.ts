'use client';

import { useSyncExternalStore } from 'react';

/**
 * DECISIONS-3112-CONTRACT 7.1 payment gate. The invoice block of an order registers here; every payment start (TEST,
 * hosted page, the organizer's split shares) awaits ensureInvoiceSaved first. Unsaved Kurumsal data is saved, a problem
 * stops the payment and shows in the block. No block (not the organizer, Bireysel, not loaded) means nothing to wait for.
 * Twin of mobile/src/features/orders/invoiceGate.ts.
 */
interface Gate { pending: boolean; run: () => Promise<boolean> }

const gates = new Map<string, Gate>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

export function setInvoiceGate(orderId: string, gate: Gate | null): void {
  const before = gates.get(orderId);
  if (gate) gates.set(orderId, gate); else gates.delete(orderId);
  if ((before?.pending ?? false) !== (gate?.pending ?? false)) emit();
}

/** true: the payment may start. */
export async function ensureInvoiceSaved(orderId: string): Promise<boolean> {
  const g = gates.get(orderId);
  return g ? g.run() : true;
}

export function invoicePending(orderId: string): boolean {
  return gates.get(orderId)?.pending ?? false;
}

/** The pay buttons use it to say that the press saves the invoice first. */
export function useInvoicePending(orderId: string): boolean {
  return useSyncExternalStore(
    l => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => invoicePending(orderId),
    () => false,
  );
}
