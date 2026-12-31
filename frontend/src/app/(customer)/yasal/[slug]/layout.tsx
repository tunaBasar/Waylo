import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Yasal metin' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
