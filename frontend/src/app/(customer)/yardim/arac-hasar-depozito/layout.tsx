import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo-server';

/** i6: the deposit and damage page of rental cars. */
export function generateMetadata(): Promise<Metadata> {
  return pageMetadata('/yardim/arac-hasar-depozito', 'Araçta hasar ve depozito', 'Kiralık araçta depozitoyu kim tutar, ne zaman geri gelir, hasar olursa ne olur.');
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
