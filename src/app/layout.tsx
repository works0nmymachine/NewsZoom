import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Meldingen } from '@/components/meldingen';
import { Nav } from '@/components/nav';
import { ZonThema } from '@/components/zon-thema';
import { plaatsVan } from '@/lib/agenda-filter';
import { zonIsDonker } from '@/lib/zon.mjs';
import { OfflineSynchronisatie } from '@/components/offline-instelling';
import { Verversen } from '@/components/verversen';
import { instellingenVan } from '@/lib/instellingen';
import { huidigeGebruiker } from '@/lib/sessie';
import './globals.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'NewsZoom',
  description: 'Volg wat je boeit. Zie wat er verandert.',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f3f4f6' },
    { media: '(prefers-color-scheme: dark)', color: '#0b1120' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [gebruiker, jar] = await Promise.all([huidigeGebruiker().catch(() => null), cookies()]);
  const thema = jar.get('nz_thema')?.value ?? 'zon';
  const instellingen = gebruiker ? await instellingenVan(gebruiker.id) : null;
  const letter = instellingen?.lettergrootte ?? 'normaal';
  const plaats = plaatsVan(instellingen?.gebied?.id);
  const daglicht = thema === 'zon' ? zonIsDonker(new Date(), plaats.lat, plaats.lon) : null;
  const gekozenThema = thema === 'zon' ? (daglicht === null ? undefined : daglicht ? 'dark' : 'light')
    : thema === 'licht' ? 'light' : thema === 'donker' ? 'dark' : undefined;
  return (
    <html lang="nl" data-theme={gekozenThema} data-letter={letter !== 'normaal' ? letter : undefined}>
      <body className={gebruiker ? 'met-tabbalk' : undefined}>
        <ZonThema lat={plaats.lat} lon={plaats.lon} actief={thema === 'zon'} />
        <OfflineSynchronisatie gebruiker={gebruiker?.id ?? null} />
        <Meldingen>
          {children}
          {gebruiker && <Nav />}
          {gebruiker && <Verversen />}
        </Meldingen>
      </body>
    </html>
  );
}
