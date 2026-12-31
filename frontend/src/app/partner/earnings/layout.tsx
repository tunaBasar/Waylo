import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Kazançlar' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
