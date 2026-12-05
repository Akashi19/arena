'use client';

import { updatePlatformSettingsAction } from '@/app/actions';
import type { PlatformSettings } from '@/lib/types';
import { FormMessage, SubmitButton, usePersistentAction } from '@/components/forms';
import { whatsappUrl } from '@/components/whatsapp-button';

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
      <h3 className="pt-2 text-sm font-semibold uppercase tracking-wider text-muted">Botón de WhatsApp en la página principal</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label">Número con código de país</span>
          <input
            type="tel"
            name="whatsappNumber"
            inputMode="tel"
            maxLength={24}
            defaultValue={settings.whatsappNumber ? `+${settings.whatsappNumber}` : ''}
            placeholder="+51 987 654 321"
            className="input"
          />
          <span className="mt-1 block text-xs text-muted">Déjalo vacío para ocultar el botón.</span>
        </label>
        <label className="block">
          <span className="label">Mensaje inicial (opcional)</span>
          <input
            name="whatsappMessage"
            maxLength={200}
            defaultValue={settings.whatsappMessage ?? ''}
            placeholder="Hola, quiero información sobre Arena"
            className="input"
          />
        </label>
      </div>
      {settings.whatsappNumber && (
        <p className="text-xs text-muted">
          Enlace actual:{' '}
          <a href={whatsappUrl(settings.whatsappNumber, settings.whatsappMessage)} target="_blank" rel="noopener noreferrer" className="text-neon underline">
            probar chat de WhatsApp
          </a>
        </p>
      )}
      <FormMessage state={state} />
      <SubmitButton pending={pending}>Guardar ajustes</SubmitButton>
    </form>
  );
}
