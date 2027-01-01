import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo-server';

/** D131: title, description, canonical address and the link card, in the reader's language. */
export function generateMetadata(): Promise<Metadata> {
  return pageMetadata('/yardim', 'Yardım', "Sipariş, ödeme, iptal ve iade hakkında sık sorulan sorular.");
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
