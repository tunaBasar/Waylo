import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Uçuşlar' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
