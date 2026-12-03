import type { Metadata } from 'next';
import { Timer } from 'lucide-react';
import { api } from '@/lib/api';
import type { PlatformSettings } from '@/lib/types';
import { formatDateTime } from '@/lib/format';
import { PlatformSettingsForm } from './settings-form';

export const metadata: Metadata = { title: 'Ajustes' };

/** Ajustes globales de la plataforma. Hoy: tiempo límite de las salas por modalidad. */
export default async function AdminSettingsPage() {
  const settings = await api<PlatformSettings>('/admin/settings');
  return (
    <section className="card max-w-2xl space-y-4 p-5">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-bold uppercase">
          <Timer className="size-5 text-neon" /> Tiempo límite de las salas
        </h2>
        <p className="mt-1 text-sm text-muted">
          Cada sala se cierra sola cuando pasa este tiempo desde su hora de inicio: si el encuentro tiene resultado queda finalizada; si
          no, se cancela (sin afectar la reputación del organizador). El cambio aplica a las salas nuevas y a las que cambien su hora de
          inicio.
        </p>
      </div>
      <PlatformSettingsForm settings={settings} />
      <p className="text-xs text-muted">Última modificación: {formatDateTime(settings.updatedAt)}</p>
    </section>
  );
}
