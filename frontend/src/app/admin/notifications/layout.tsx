import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Bildirimler' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
