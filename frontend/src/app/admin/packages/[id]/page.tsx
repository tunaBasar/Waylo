'use client';

import { useParams } from 'next/navigation';
import { AdminPackagePage } from '@/components/packages/panel/AdminPackagePage';

export default function EditAdminPackagePage() {
  const { id } = useParams<{ id: string }>();
  return <AdminPackagePage key={id} id={id} />;
}
