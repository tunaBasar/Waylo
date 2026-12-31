import type { Metadata } from 'next';
import PartnerShell from './PartnerShell';

// WCAG 2.4.2: "Rezervasyonlar | Waylo İşletme"; the overview page takes the default.
export const metadata: Metadata = {
  title: { absolute: 'Genel Bakış | Waylo İşletme', template: '%s | Waylo İşletme' },
};

export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  return <PartnerShell>{children}</PartnerShell>;
}
