import { NextResponse, type NextRequest } from 'next/server';

/**
 * D131: without WAYLO_PUBLIC_INDEXING=true every answer says "noindex" (test and staging never land in a search engine).
 * With it, the private pages say so too; robots.txt keeps them out as well.
 */
const PRIVATE = /^\/(partner|admin|orders|cart|profile|quotes|settings|favourites|friends|price-alerts|split-invitations|support|rentals|odeme|plan|login|register|verify|verify-email-sent|forgot-password|reset-password|isletme\/basvuru|kurumsal\/talepler)(\/|$)/;

export function proxy(req: NextRequest) {
  const res = NextResponse.next();
  const open = (process.env.WAYLO_PUBLIC_INDEXING ?? '').trim().toLowerCase() === 'true';
  if (!open || PRIVATE.test(req.nextUrl.pathname)) res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}

export const config = {
  // pages only: static files, images and the metadata routes keep their own headers
  matcher: ['/((?!_next/|icons/|images/|favicon.ico|apple-icon.png|manifest.webmanifest|robots.txt|sitemap.xml).*)'],
};
