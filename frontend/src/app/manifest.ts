import type { MetadataRoute } from 'next';

/** D131: "Ana ekrana ekle" gives the Waylo icon of the app (mobile/assets/images/waylo-icon.png), nothing new drawn. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Waylo',
    short_name: 'Waylo',
    description: 'Otel, uçak, otobüs ve araç kiralamayı tek sepette birleştiren seyahat platformu',
    lang: 'tr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    // the web's primary colour (globals.css --primary)
    theme_color: '#0f766e',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
