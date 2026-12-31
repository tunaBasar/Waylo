'use client';

import Image from 'next/image';
import { LOGIN_PHOTO, loginPhotoAlt, loginPhotoCaption } from '@/lib/login-photo';
import { useT } from '@/lib/i18n-context';

/** Full-bleed still photo with the scrim of the theme and its credit line (author and licence). */
export default function PhotoBackground() {
  const { t } = useT();
  return (
    <>
      <Image
        src={LOGIN_PHOTO.src}
        alt={loginPhotoAlt(t)}
        fill
        priority
        sizes="100vw"
        className="object-cover"
      />
      <div className="absolute inset-0 bg-scrim" />
      <p className="absolute bottom-2 left-3 right-3 z-10 text-xs text-white/80 [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">
        {loginPhotoCaption(t)}
      </p>
    </>
  );
}
