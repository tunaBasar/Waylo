import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Araç seçimi' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
