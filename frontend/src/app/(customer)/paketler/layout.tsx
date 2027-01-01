import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo-server';

/** D131: title, description, canonical address and the link card, in the reader's language. */
export function generateMetadata(): Promise<Metadata> {
  return pageMetadata('/paketler', 'Hazır paketler', "İşletmelerin ve Waylo'nun hazırladığı otel, ulaşım ve araç içeren tatil paketleri. Fiyat, seçtiğiniz tarihlere göre canlı olarak hesaplanır.");
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
