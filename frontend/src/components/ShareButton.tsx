'use client';

import { hotelShareData, type ShareStay } from '@/lib/share';
import { ShareSheet } from '@/components/ShareSheet';

/** "Paylaş" for a hotel page (D142: one share component). `stay` puts the dates and party in the link. */
export function ShareButton({ hotel, stay, className = '' }: { hotel: { id: string; name: string; city?: string | null }; stay?: ShareStay | null; className?: string }) {
  return <ShareSheet className={className} testId="hotel-share" data={() => hotelShareData(window.location.origin, hotel, stay)} />;
}
