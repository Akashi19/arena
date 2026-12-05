'use client';

import { updatePlatformSettingsAction } from '@/app/actions';
import type { PlatformSettings } from '@/lib/types';
import { FormMessage, SubmitButton, usePersistentAction } from '@/components/forms';

const LEVELS = [
  ['levelIntermediateWins', 'Intermedio'],
  ['levelAdvancedWins', 'Avanzado'],
  ['levelExpertWins', 'Experto'],
  ['levelProfessionalWins', 'Profesional'],
] as const;

export function PlatformSettingsForm({ settings }: { settings: PlatformSettings }) {
  const [state, onSubmit, pending] = usePersistentAction(updatePlatformSettingsAction, {});
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-4">
      <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">Tiempo límite de las salas</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label">Salas 1 vs 1 (minutos)</span>
          <input type="number" name="lobbyIndividualMinutes" min={5} max={1440} step={1} required defaultValue={settings.lobbyIndividualMinutes} className="input" />
        </label>
        <label className="block">
          <span className="label">Salas por equipos (minutos)</span>
          <input type="number" name="lobbyTeamMinutes" min={5} max={1440} step={1} required defaultValue={settings.lobbyTeamMinutes} className="input" />
        </label>
      </div>
      <h3 className="pt-2 text-sm font-semibold uppercase tracking-wider text-muted">Victorias oficiales para subir de nivel</h3>
      <p className="text-xs text-muted">
        Por videojuego. Todos empiezan como Principiante; cada nivel debe exigir más victorias que el anterior. Si bajas un valor, los
        jugadores que ya lo cumplen suben al guardar. El nivel nunca baja.
      </p>
      <div className="grid gap-4 sm:grid-cols-4">
        {LEVELS.map(([name, label]) => (
          <label key={name} className="block">
            <span className="label">{label}</span>
            <input type="number" name={name} min={1} max={100000} step={1} required defaultValue={settings[name]} className="input" />
          </label>
        ))}
      </div>
      <FormMessage state={state} />
      <SubmitButton pending={pending}>Guardar ajustes</SubmitButton>
    </form>
  );
}
