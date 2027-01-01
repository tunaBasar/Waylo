import type { Metadata } from 'next';

// the real title (tour only: "Paket tur bilgi formu ve paket tur sözleşmesi") is set by the page once the order is read
export const metadata: Metadata = { title: 'Sözleşme' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
