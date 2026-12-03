'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { TimerOff, Timer } from 'lucide-react';
import type { TournamentStatus } from '@/lib/types';

const noop = () => () => {};
const useIsClient = () => useSyncExternalStore(noop, () => true, () => false);

/**
 * Hora de cierre de la sala y tiempo restante. La hora depende de la zona del navegador: se pinta solo en el
 * cliente. La API cierra la sala sola al vencer (con resultado queda finalizada; sin él, cancelada).
 */
export function LobbyCountdown({ closesAt, status, minutes }: { closesAt: string; status: TournamentStatus; minutes: number }) {
  const isClient = useIsClient();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  if (status === 'FINISHED' || status === 'CANCELLED') return null;

  const end = Date.parse(closesAt);
  const left = Math.ceil((end - now) / 60_000);
  const expired = isClient && left <= 0;
  const clock = new Date(end).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  const date = new Date(end).toLocaleDateString('es', { day: 'numeric', month: 'short' });
  const days = Math.floor(left / (60 * 24));
  const hours = Math.floor((left % (60 * 24)) / 60);
  const remaining = days ? `${days} d ${hours} h` : hours ? `${hours} h ${left % 60} min` : `${left} min`;

  return (
    <div
      className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${expired ? 'border-danger/50 bg-danger/10 text-danger' : 'border-amber/40 bg-amber/10 text-amber'}`}
      role="status"
    >
      {expired ? <TimerOff className="mt-0.5 size-5 shrink-0" /> : <Timer className="mt-0.5 size-5 shrink-0" />}
      <p>
        {expired ? (
          <>Se cumplió el tiempo límite: la sala se está cerrando.</>
        ) : (
          <>
            Tiempo límite de {minutes} min.{' '}
            {isClient && (
              <>
                La sala se cierra el <b>{date} a las {clock}</b> (quedan {remaining}).
              </>
            )}{' '}
            Si para entonces no hay un resultado registrado, se cancela.
          </>
        )}
      </p>
    </div>
  );
}
