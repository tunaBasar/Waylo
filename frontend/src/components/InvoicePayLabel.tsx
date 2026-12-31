'use client';

import { useT } from '@/lib/i18n-context';
import { useInvoicePending } from '@/lib/invoice-gate';
import { INVOICE_SAVE_AND_PAY } from '@/lib/invoice';

/**
 * DECISIONS-3112-CONTRACT 7.1: the label of a pay button says that the press saves the unsaved Kurumsal invoice first.
 * suffix keeps the mode note of the button (" (TEST ÖDEME)").
 */
export function InvoicePayLabel({ orderId, children, suffix = '' }: { orderId: string; children: React.ReactNode; suffix?: string }) {
  const { t } = useT();
  const pending = useInvoicePending(orderId);
  return <>{pending ? `${t(INVOICE_SAVE_AND_PAY)}${suffix}` : children}</>;
}
