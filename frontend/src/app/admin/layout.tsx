import type { Metadata } from 'next';
import AdminShell from './AdminShell';

// WCAG 2.4.2: "Siparişler | Waylo Yönetim"; the overview page takes the default.
export const metadata: Metadata = {
  title: { absolute: 'Genel Bakış | Waylo Yönetim', template: '%s | Waylo Yönetim' },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
