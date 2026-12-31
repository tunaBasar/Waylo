'use client';

import { use } from 'react';
import { TourEditor } from '@/components/tours/TourEditor';

export default function EditTourPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <TourEditor tourId={id} />;
}
