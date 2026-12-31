import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Araç dönüşleri' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
