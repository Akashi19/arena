import type { Metadata } from 'next';
import Link from 'next/link';
import { Swords } from 'lucide-react';
import { api, qs } from '@/lib/api';
import type { Discipline, Paginated, TournamentCard as Card } from '@/lib/types';
import { TournamentCard } from '@/components/tournament-card';
import { EmptyState, Pagination } from '@/components/ui';
import { TournamentFilters } from '@/components/tournament-filters';

export const metadata: Metadata = {
  title: 'Salas',
  description: 'Partidas de única vez entre 2 jugadores o 2 equipos, con cuota de inscripción y chat entre participantes.',
};

const KEYS = ['q', 'category', 'sport', 'game', 'country', 'city', 'from', 'to', 'mode', 'status', 'feeMin', 'feeMax', 'online', 'verifiedOnly', 'sort', 'page'] as const;

/** Salas (lobbies): un único encuentro sin torneo. Mismos filtros que los torneos, excepto el formato. */
export default async function LobbiesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const query: Record<string, string> = {};
  for (const k of KEYS) {
    const v = sp[k];
    if (typeof v === 'string' && v) query[k] = v;
  }
  const [result, sports, games] = await Promise.all([
    api<Paginated<Card>>('/tournaments', { auth: false, query: { ...query, lobby: 'true', pageSize: 12 } }),
    api<Discipline[]>('/sports', { auth: false }),
    api<Discipline[]>('/games', { auth: false }),
  ]);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="section-title flex items-center gap-2">
            <Swords className="size-7 text-neon-2" /> Salas
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Encuentros de única vez: 1 vs 1 o equipo vs equipo, sin torneo. Inscríbete, paga la cuota si la tiene y coordina con tu
            rival en el chat privado de la sala. · {result.total} {result.total === 1 ? 'sala' : 'salas'}
          </p>
        </div>
        <Link href="/dashboard/salas/nueva" className="btn-ghost">
          <Swords className="size-4" /> Crear sala
        </Link>
      </div>
      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <TournamentFilters sports={sports} games={games} lobby />
        <div>
          {result.items.length ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {result.items.map((t) => (
                <TournamentCard key={t.id} t={t} />
              ))}
            </div>
          ) : (
            <EmptyState title="No hay salas abiertas">Prueba con otros filtros o vuelve más tarde.</EmptyState>
          )}
          <Pagination page={result.page} totalPages={result.totalPages} hrefFor={(p) => `/salas${qs({ ...query, page: p })}`} />
        </div>
      </div>
    </div>
  );
}
