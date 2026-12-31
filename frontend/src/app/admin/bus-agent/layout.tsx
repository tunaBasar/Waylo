import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Acente bilgileri' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
