'use client';

import { useRouteFocus } from '@/lib/a11y';

/** i5: after each change of page the focus goes to the new page's h1 (lib/a11y). Rendered once in the root layout. */
export function RouteFocus() {
  useRouteFocus();
  return null;
}
