import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Stopaj raporu' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
