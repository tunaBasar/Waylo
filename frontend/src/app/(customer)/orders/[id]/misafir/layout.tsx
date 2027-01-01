import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Misafir belgesi' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
