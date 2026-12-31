import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Ekip' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
