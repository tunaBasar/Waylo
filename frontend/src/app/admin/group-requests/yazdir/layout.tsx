import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Listeyi yazdır' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
