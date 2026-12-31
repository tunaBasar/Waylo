import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Koltuk planı' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
