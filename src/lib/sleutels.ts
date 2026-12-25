// Welke API-sleutels NewsZoom kent, waar je ze aanvraagt en hoe. Getoond bij een koppeling die een sleutel nodig
// heeft. De sleutel zelf hoort alleen in /srv/newszoom/app/.env.newszoom op de server, nooit in de app of de repo.
export type SleutelInfo = { naam: string; aanvragen: string; stappen: string[] };

export const SLEUTELS: Record<string, SleutelInfo> = {
  NS_API_KEY: {
    naam: 'NS API-portaal',
    aanvragen: 'https://apiportal.ns.nl',
    stappen: [
      'Maak een gratis account aan op het NS API-portaal.',
      'Abonneer je op het product voor reisinformatie (storingen en werkzaamheden).',
      'Kopieer de Primary key uit je profiel.',
    ],
  },
  TMDB_API_KEY: {
    naam: 'The Movie Database',
    aanvragen: 'https://www.themoviedb.org/settings/api',
    stappen: [
      'Maak een gratis account aan bij The Movie Database.',
      'Vraag onder Settings → API een API-sleutel aan (persoonlijk, niet-commercieel gebruik).',
      'Kopieer de API Key (v3).',
    ],
  },
  TICKETMASTER_API_KEY: {
    naam: 'Ticketmaster',
    aanvragen: 'https://developer.ticketmaster.com/',
    stappen: [
      'Maak een gratis account aan bij Ticketmaster Developer.',
      'Open My Apps; daar staat automatisch een app.',
      'Kopieer de Consumer Key van die app.',
    ],
  },
};

/** De variabele uit een melding als "Vraagt een API-key (NS_API_KEY) op de server." */
export const sleutelUit = (tekst: string | null | undefined) => /\(([A-Z][A-Z0-9_]{2,40})\)/.exec(String(tekst ?? ''))?.[1] ?? null;
