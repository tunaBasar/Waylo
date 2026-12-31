import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Otobüs belgeleri' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
