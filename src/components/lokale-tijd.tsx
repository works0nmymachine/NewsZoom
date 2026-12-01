'use client';

import { useSyncExternalStore } from 'react';

// Hydration uses the server fallback, then React reads the client snapshot in the device locale.
const subscribe = () => () => {};

export function LokaleTijd({ iso, fallback }: { iso: string; fallback: string }) {
  const tekst = useSyncExternalStore(subscribe, () => {
    const datum = new Date(iso);
    return Number.isFinite(datum.getTime())
      ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(datum)
      : fallback;
  }, () => fallback);
  return <time dateTime={iso}>{tekst}</time>;
}
