import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Yeni tur' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
