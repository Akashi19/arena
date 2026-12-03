import { Clock, HandCoins, ShieldCheck, TimerOff } from 'lucide-react';
import type { LobbyLimits, TournamentMode } from '@/lib/types';

/** Comisión informativa de Arena sobre la cuota de las salas (uso de la plataforma y pago seguro). */
export const LOBBY_FEE_PERCENT = 50;
/** Minutos de tolerancia desde la hora de inicio para que los jugadores ingresen a la sala. */
export const LOBBY_TOLERANCE_MINUTES = 10;
/** Tiempo límite por defecto (el vigente lo configura el administrador: GET /settings/lobbies). */
export const DEFAULT_LOBBY_LIMITS: LobbyLimits = { individualMinutes: 30, teamMinutes: 90 };

/** Condiciones de las salas: comisión, cuándo se hacen efectivos los pagos, tolerancia de ingreso y tiempo límite. */
export function LobbyTerms({
  paid = true,
  className = '',
  limits = DEFAULT_LOBBY_LIMITS,
  mode,
}: {
  paid?: boolean;
  className?: string;
  limits?: LobbyLimits;
  /** Con modalidad se muestra solo su tiempo límite; sin ella, ambos */
  mode?: TournamentMode;
}) {
  return (
    <section className={`rounded-2xl border border-neon-2/30 bg-neon-2/5 p-4 text-sm ${className}`} aria-label="Condiciones de la sala">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-neon-2">
        Condiciones de la sala
      </h2>
      <ul className="space-y-2 text-muted">
        {paid && (
          <li className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-neon-2" />
            <span>
              Arena toma una comisión del <b className="text-ink">{LOBBY_FEE_PERCENT} % de la cuota de inscripción</b> por el uso de la
              plataforma y el pago seguro.
            </span>
          </li>
        )}
        {paid && (
          <li className="flex items-start gap-2">
            <HandCoins className="mt-0.5 size-4 shrink-0 text-neon-2" />
            <span>Los pagos se hacen efectivos luego de cada partida.</span>
          </li>
        )}
        <li className="flex items-start gap-2">
          <Clock className="mt-0.5 size-4 shrink-0 text-neon-2" />
          <span>
            Hay una <b className="text-ink">tolerancia de {LOBBY_TOLERANCE_MINUTES} minutos</b> desde la hora de inicio para que los
            jugadores ingresen.
          </span>
        </li>
        <li className="flex items-start gap-2">
          <TimerOff className="mt-0.5 size-4 shrink-0 text-neon-2" />
          <span>
            La sala se cierra sola{' '}
            {mode ? (
              <b className="text-ink">{mode === 'TEAM' ? limits.teamMinutes : limits.individualMinutes} minutos</b>
            ) : (
              <>
                <b className="text-ink">{limits.individualMinutes} minutos en 1 vs 1</b> y{' '}
                <b className="text-ink">{limits.teamMinutes} minutos en equipos</b>
              </>
            )}{' '}
            después de la hora de inicio. Si no hay un resultado registrado, se cancela.
          </span>
        </li>
      </ul>
    </section>
  );
}
