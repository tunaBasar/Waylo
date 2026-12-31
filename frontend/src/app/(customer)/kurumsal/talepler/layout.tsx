import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Grup taleplerim' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
