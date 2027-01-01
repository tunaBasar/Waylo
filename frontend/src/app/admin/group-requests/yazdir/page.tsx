'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { GroupPrintList } from '@/components/group/GroupPrintList';
import { groupPaths } from '@/lib/group-request';

/** D151 the same room and passenger list for operations (who may see the full list). */
export default function AdminGroupPrintPage() {
  return <Suspense fallback={null}><View /></Suspense>;
}

function View() {
  const q = useSearchParams();
  const id = q.get('id') ?? '';
  const kind = q.get('tur') === 'oda' ? 'ROOMS' : 'PASSENGERS';
  return id ? <GroupPrintList path={groupPaths.adminPrint(id, kind)} kind={kind} /> : null;
}
