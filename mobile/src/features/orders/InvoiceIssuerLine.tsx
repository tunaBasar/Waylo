import { useT } from '@/i18n/LanguageContext';
import { useEffect, useState } from 'react';
import { Muted } from '@/components/ui';
import { sellerFacts, type SellerItem } from '@/features/legal/sellerFacts';
import { invoiceIssuerSentence } from './company-profile';

/** COMPANY-CUSTOMERS-CONTRACT 3.5 app twin: who issues the invoice, with the sellers of the items. No date is promised. */
export function InvoiceIssuerLine({ items }: { items: SellerItem[] }) {
  const { t } = useT();
  const [names, setNames] = useState<string[]>([]);
  const key = items.map((i) => i.id).join(',');
  useEffect(() => {
    let alive = true;
    sellerFacts(items, undefined, t).then((f) => {
      if (!alive) return;
      setNames(items.map((i) => f[i.id]?.provider || i.agencyName || i.flight?.airline || '').filter(Boolean));
    }).catch(() => { /* the general sentence stays */ });
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- the item ids are the identity
  return <Muted>{invoiceIssuerSentence(names, t)}</Muted>;
}
