import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Toplu fiyat' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
