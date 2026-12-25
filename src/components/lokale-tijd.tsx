'use client';

import { useSyncExternalStore } from 'react';

// Hydration uses the server fallback, then React reads the client snapshot: Dutch text (the app is Dutch), in the
// time zone of the device.
const subscribe = () => () => {};

export function LokaleTijd({ iso, fallback }: { iso: string; fallback: string }) {
  const tekst = useSyncExternalStore(subscribe, () => {
    const datum = new Date(iso);
    return Number.isFinite(datum.getTime())
      ? new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(datum)
      : fallback;
  }, () => fallback);
  return <time dateTime={iso}>{tekst}</time>;
}
