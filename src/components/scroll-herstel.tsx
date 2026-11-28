'use client';

import { useEffect } from 'react';

/**
 * Leespositie bewaren: bij terugkomen (terugknop, herladen) staat de lijst weer waar je was. Een koude start
 * van de app begint bovenaan. De positie staat alleen in sessionStorage van dit tabblad.
 */
export function ScrollHerstel({ sleutel }: { sleutel: string }) {
  useEffect(() => {
    const k = `nz-scroll:${sleutel}`;
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const terug = nav?.type === 'back_forward' || nav?.type === 'reload';
    try {
      const y = Number(sessionStorage.getItem(k));
      if (terug && y > 0) requestAnimationFrame(() => window.scrollTo(0, y));
    } catch { /* geen opslag: niets herstellen */ }
    let t: ReturnType<typeof setTimeout> | null = null;
    const bewaar = () => {
      if (t) return;
      t = setTimeout(() => { t = null; try { sessionStorage.setItem(k, String(window.scrollY)); } catch { /* */ } }, 300);
    };
    window.addEventListener('scroll', bewaar, { passive: true });
    return () => window.removeEventListener('scroll', bewaar);
  }, [sleutel]);
  return null;
}
