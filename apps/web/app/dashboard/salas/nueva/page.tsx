import type { Metadata } from 'next';
import Link from 'next/link';
import { MessagesSquare, Sparkles, Swords, Users } from 'lucide-react';
import { gamesWithRanks } from '@/lib/catalog';
import { api } from '@/lib/api';
import { requireOrganizer } from '@/lib/session';
import type { Discipline, LobbyLimits, PaymentAccountInfo } from '@/lib/types';
import { TournamentForm } from '@/components/tournament-form';
import { DEFAULT_LOBBY_LIMITS, LobbyTerms } from '@/components/lobby-terms';

export const metadata: Metadata = { title: 'Crear sala' };

interface Usage {
  plan: { name: string };
  usage: { activeTournaments: { used: number; limit: number | null }; participantsPerTournament: { limit: number } };
}

/** Sala (lobby): un único encuentro entre 2 jugadores o 2 equipos, sin torneo, con cuota opcional y chat privado. */
export default async function NewLobbyPage() {
  await requireOrganizer('/dashboard/salas/nueva');
  const [sports, games, sub, collect, limits] = await Promise.all([
    api<Discipline[]>('/sports', { auth: false }),
    gamesWithRanks(),
    api<Usage>('/me/subscription'),
    api<PaymentAccountInfo>('/me/payment-account'),
    api<LobbyLimits>('/settings/lobbies', { auth: false }).catch(() => DEFAULT_LOBBY_LIMITS),
  ]);
  const { used, limit } = sub.usage.activeTournaments;
  const atLimit = limit !== null && used >= limit;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="section-title flex items-center gap-2">
          <Swords className="size-7 text-neon-2" /> Crear sala
        </h1>
        <p className="text-sm text-muted">Una partida de única vez, sin crear un torneo.</p>
      </div>
      <ul className="grid gap-3 text-sm sm:grid-cols-3">
        <li className="card flex items-start gap-2 p-3.5">
          <Users className="mt-0.5 size-4 shrink-0 text-neon" /> 2 participantes: jugador vs jugador o equipo vs equipo.
        </li>
        <li className="card flex items-start gap-2 p-3.5">
          <Swords className="mt-0.5 size-4 shrink-0 text-neon" /> Un único encuentro; registras el resultado como en cualquier partida. No puntúa en el ranking.
        </li>
        <li className="card flex items-start gap-2 p-3.5">
          <MessagesSquare className="mt-0.5 size-4 shrink-0 text-neon" /> Chat privado entre los participantes confirmados y tú.
        </li>
      </ul>
      <LobbyTerms limits={limits} />
      {atLimit && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber/50 bg-amber/10 p-4 text-sm text-amber">
          <Sparkles className="mt-0.5 size-5 shrink-0" />
          <p>
            Has alcanzado el límite de {limit} partidas activas de tu plan {sub.plan.name} (las salas también cuentan). Puedes finalizar o
            cancelar una, o <Link href="/dashboard/suscripcion" className="font-semibold underline">actualizar tu suscripción</Link>.
          </p>
        </div>
      )}
      <TournamentForm sports={sports} games={games} maxParticipantsLimit={sub.usage.participantsPerTournament.limit} collect={collect} lobby lobbyLimits={limits} />
    </div>
  );
}
