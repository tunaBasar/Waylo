import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'İşletme başvurusu' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
