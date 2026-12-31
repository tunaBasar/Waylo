import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Otobüs yolcu aydınlatma metni' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
