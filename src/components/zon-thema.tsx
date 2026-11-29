'use client';

import { useEffect } from 'react';
import { zonIsDonker } from '@/lib/zon.mjs';

/** Het gekozen lokale nieuwsgebied bepaalt de zon, geen locatiepermissie nodig.
 * Geen bruikbaar zontijdstip: automatische systeemvoorkeur blijft gelden.
 */
export function ZonThema({ lat, lon, actief }: { lat: number; lon: number; actief: boolean }) {
  useEffect(() => {
    if (!actief) return;
    const bijwerken = () => {
      const donker = zonIsDonker(new Date(), lat, lon);
      document.documentElement.dataset.theme = donker === null ? '' : donker ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', donker ? '#0b1120' : '#f3f4f6');
    };
    bijwerken();
    const id = window.setInterval(bijwerken, 60_000);
    document.addEventListener('visibilitychange', bijwerken);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', bijwerken); };
  }, [actief, lat, lon]);
  return null;
}
