import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo-server';

/** D131: title, description, canonical address and the link card, in the reader's language. */
export function generateMetadata(): Promise<Metadata> {
  return pageMetadata('/turlar', 'Turlar', "TÜRSAB üyesi seyahat acentelerinin rehberli paket turları. Program, fiyat ve iptal koşulları her turun sayfasında.");
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
