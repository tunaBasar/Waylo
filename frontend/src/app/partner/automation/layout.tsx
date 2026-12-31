import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Otomatik takvim' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
