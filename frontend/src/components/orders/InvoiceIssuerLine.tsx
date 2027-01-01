'use client';

import { useT } from '@/lib/i18n-context';
import { useEffect, useState } from 'react';
import { sellerFacts, type SellerItem } from '@/lib/seller-facts';
import { invoiceIssuerSentence } from '@/lib/company-profile';

/**
 * COMPANY-CUSTOMERS-CONTRACT 3.5 (y1): who issues the invoice, one true sentence with the sellers of the items (provider,
 * airline or agency as the seller box shows them). No date is promised.
 */
export function InvoiceIssuerLine({ items }: { items: SellerItem[] }) {
  const { t } = useT();
  const [names, setNames] = useState<string[]>([]);
  const key = items.map(i => i.id).join(',');
  useEffect(() => {
    let alive = true;
    sellerFacts(items, undefined, t).then(f => {
      if (!alive) return;
      setNames(items.map(i => f[i.id]?.provider || i.agencyName || i.flight?.airline || '').filter(Boolean));
    }).catch(() => { /* the general sentence stays */ });
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- the item ids are the identity
  return <p className="mt-2 text-xs text-on-surface-variant" data-testid="invoice-issuer">{invoiceIssuerSentence(names, t)}</p>;
}
