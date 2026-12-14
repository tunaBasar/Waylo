'use client';

import { useParams } from 'next/navigation';
import { PartnerPackagePage } from '@/components/packages/panel/PartnerPackagePage';

export default function EditPartnerPackagePage() {
  const { id } = useParams<{ id: string }>();
  return <PartnerPackagePage key={id} id={id} />;
}
