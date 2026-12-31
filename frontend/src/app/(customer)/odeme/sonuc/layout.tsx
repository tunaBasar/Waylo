import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Ödeme sonucu' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
