'use client';

/**
 * y3-isitme-engelli-2: cacheComponents keeps a visited route alive in a hidden Activity, so a second address of the same
 * search page (a date change, a link from the order) showed the state of the first visit. The address is the only truth
 * for dates and party: when those parameters change, the page content starts again from the address. Other parameters
 * (filters, sort) keep the state.
 */
import { Fragment, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';

export function urlStateKey(params: URLSearchParams, names: readonly string[]): string {
  return names.map(n => `${n}=${params.getAll(n).join(',')}`).join('&');
}

export function UrlKeyed({ names, children }: { names: readonly string[]; children: ReactNode }) {
  const params = useSearchParams();
  return <Fragment key={urlStateKey(params, names)}>{children}</Fragment>;
}
