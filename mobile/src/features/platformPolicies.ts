import { useEffect, useState } from 'react';
import { api } from '@/api';
import type { PlatformPolicies } from '@/features/format';

let cached: Promise<PlatformPolicies> | null = null;

/** GET /api/cancellation-policies, fetched once per app run. A failure gives an empty map (no text shown). */
function load(): Promise<PlatformPolicies> {
  if (!cached) {
    cached = api.get<PlatformPolicies>('/api/cancellation-policies').then((r) => r ?? {}).catch(() => {
      cached = null;
      return {} as PlatformPolicies;
    });
  }
  return cached;
}

export function usePlatformPolicies(): PlatformPolicies {
  const [rules, setRules] = useState<PlatformPolicies>({});
  useEffect(() => {
    let live = true;
    load().then((r) => { if (live) setRules(r); });
    return () => { live = false; };
  }, []);
  return rules;
}
