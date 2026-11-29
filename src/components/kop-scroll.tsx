'use client';

import { useEffect } from 'react';

/** Zet data-gescrold op <html> zodra de pagina een stukje is gescrold; de vaste kop wordt dan compact (CSS). */
export function KopScroll() {
  useEffect(() => {
    const zet = () => document.documentElement.toggleAttribute('data-gescrold', window.scrollY > 24);
    zet();
    window.addEventListener('scroll', zet, { passive: true });
    return () => { window.removeEventListener('scroll', zet); document.documentElement.removeAttribute('data-gescrold'); };
  }, []);
  return null;
}
