import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo-server';

/** D131: title, description, canonical address and the link card, in the reader's language. */
export function generateMetadata(): Promise<Metadata> {
  return pageMetadata('/kurumsal', 'Kurumsal ve grup', "Kurumsal fatura ve kalabalık gruplar için teklif isteyin.");
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
