'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

/** Safe local `next` target, or null. */
export function safeNext(next: string | null): string | null {
  // same rule as lib/pending-next safePath: no control characters (a tab turns "/\t/x.org" into "//x.org")
  return next && /^\/(?![/\\])[^\u0000-\u001f\u007f\\]*$/.test(next) ? next : null;
}

function Inner({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const next = safeNext(useSearchParams().get('next'));
  return <Link href={next ? `${href}?next=${encodeURIComponent(next)}` : href} className={className}>{children}</Link>;
}

/** Link between /login and /register that keeps the `next` target (the business application wizard returns after login). */
export function KeepNextLink(props: { href: string; className?: string; children: React.ReactNode }) {
  return (
    <Suspense fallback={<Link href={props.href} className={props.className}>{props.children}</Link>}>
      <Inner {...props} />
    </Suspense>
  );
}
