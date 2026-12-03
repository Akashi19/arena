'use client';

import { updatePlatformSettingsAction } from '@/app/actions';
import type { PlatformSettings } from '@/lib/types';
import { FormMessage, SubmitButton, usePersistentAction } from '@/components/forms';

export function PlatformSettingsForm({ settings }: { settings: PlatformSettings }) {
  const [state, onSubmit, pending] = usePersistentAction(updatePlatformSettingsAction, {});
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-4">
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
      <FormMessage state={state} />
      <SubmitButton pending={pending}>Guardar ajustes</SubmitButton>
    </form>
  );
}
