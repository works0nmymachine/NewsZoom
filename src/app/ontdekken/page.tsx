import { redirect } from 'next/navigation';

/** Ontdekken heet nu Zoeken: oude links en bladwijzers sturen door, met dezelfde zoekopdracht en filters. */
export default async function Ontdekken({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = await searchParams;
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) for (const x of Array.isArray(v) ? v : v ? [v] : []) s.append(k, x);
  redirect(`/zoeken${s.size ? `?${s}` : ''}`);
}
