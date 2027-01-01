import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Şirket bilgilerim' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
