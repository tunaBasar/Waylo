'use client';

import { Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { GroupPrintList } from '@/components/group/GroupPrintList';
import { groupPaths } from '@/lib/group-request';

/** D151 print page of the owner of the request: ?tur=oda or ?tur=yolcu. */
export default function GroupPrintPage() {
  return <Suspense fallback={null}><View /></Suspense>;
}

function View() {
  const { id } = useParams<{ id: string }>();
  const kind = useSearchParams().get('tur') === 'oda' ? 'ROOMS' : 'PASSENGERS';
  return <GroupPrintList path={groupPaths.print(id, kind)} kind={kind} />;
}
