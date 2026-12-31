import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Tek yön' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
