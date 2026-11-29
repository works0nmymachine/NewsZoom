'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

export type KaartPunt = { id: string; lat: number; lon: number; titel: string; sub: string; kleur: string; href: string; plek?: { naam: string; href: string } };

/**
 * Kaart met punten (evenementen of verkeersmeldingen). OpenStreetMap-tegels, Leaflet gebundeld (geen extern script).
 * Punten op dezelfde plek (bijvoorbeeld één podium) worden één cirkel met een lijst in de popup.
 */
export function KaartWeergave({ punten, midden, zoom = 12, klein = false }: { punten: KaartPunt[]; midden: { lat: number; lon: number }; zoom?: number; klein?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let kaart: import('leaflet').Map | null = null;
    let weg = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (weg || !ref.current) return;
      kaart = L.map(ref.current, { zoomControl: true, attributionControl: true }).setView([midden.lat, midden.lon], zoom);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(kaart);
      const perPlek = new Map<string, KaartPunt[]>();
      for (const p of punten) {
        const k = `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`;
        perPlek.set(k, [...(perPlek.get(k) ?? []), p]);
      }
      const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
      const grenzen: [number, number][] = [];
      for (const groep of perPlek.values()) {
        const p = groep[0];
        grenzen.push([p.lat, p.lon]);
        const html = groep.slice(0, 8).map((x) => `<a href="${esc(x.href)}"><strong>${esc(x.titel)}</strong></a><br><span>${esc(x.sub)}</span>`).join('<hr>')
          + (groep.length > 8 ? `<hr><span>en nog ${groep.length - 8}</span>` : '')
          + (p.plek ? `<hr><a href="${esc(p.plek.href)}">Hele agenda van ${esc(p.plek.naam)}</a>` : '');
        L.circleMarker([p.lat, p.lon], klein ? { radius: 5, color: '#ffffff', fillColor: p.kleur, fillOpacity: 0.9, weight: 1 } : { radius: Math.min(14, 6 + groep.length), color: p.kleur, fillColor: p.kleur, fillOpacity: 0.75, weight: 2 })
          .bindPopup(html, { maxWidth: 260 }).addTo(kaart);
      }
      if (grenzen.length > 1) kaart.fitBounds(grenzen, { padding: [24, 24], maxZoom: 14 });
    })();
    return () => { weg = true; kaart?.remove(); };
  }, [punten, midden.lat, midden.lon, zoom, klein]);
  return <div ref={ref} className="kaartweergave" role="region" aria-label="Kaart" />;
}

/** Schakelaar Lijst | Kaart (via de adresregel, zodat terug en delen werken). */
export function WeergaveKeuze({ lijst, kaart, actief }: { lijst: string; kaart: string; actief: 'lijst' | 'kaart' }) {
  return (
    <nav className="segmenten segmenten-klein weergave-keuze" aria-label="Weergave">
      <a href={lijst} aria-current={actief === 'lijst' ? 'page' : undefined}>Lijst</a>
      <a href={kaart} aria-current={actief === 'kaart' ? 'page' : undefined}>Kaart</a>
    </nav>
  );
}
