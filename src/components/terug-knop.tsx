import Link from 'next/link';
import { Icoon } from './iconen';

/** Terug gaat altijd één niveau omhoog in de app (de bovenliggende pagina), niet naar het vorige scherm in de geschiedenis. */
export function TerugKnop({ standaard }: { standaard: string }) {
  return (
    <Link href={standaard} className="icoonknop terug" aria-label="Terug">
      <Icoon naam="terug" />
    </Link>
  );
}
