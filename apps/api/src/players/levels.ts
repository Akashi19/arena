import type { Prisma } from '../generated/prisma/client.js';
import type { CompetitiveLevel } from '../generated/prisma/enums.js';
import { levelIndex } from '../common/utils/access.js';

type Db = Prisma.TransactionClient;

/**
 * Victorias oficiales necesarias para cada nivel (por videojuego). Todos empiezan como Principiante y el
 * nivel sube solo al alcanzar el umbral: el jugador no puede elegirlo. Los valores vigentes los configura
 * SUPERADMIN en los ajustes de la plataforma; estos son los valores por defecto.
 */
export type LevelWinThresholds = Record<Exclude<CompetitiveLevel, 'BEGINNER'>, number>;
export const DEFAULT_LEVEL_WINS: LevelWinThresholds = { INTERMEDIATE: 10, ADVANCED: 25, EXPERT: 50, PROFESSIONAL: 100 };

const DESCENDING = ['PROFESSIONAL', 'EXPERT', 'ADVANCED', 'INTERMEDIATE'] as const;
const LEVEL_NAME: Record<CompetitiveLevel, string> = {
  BEGINNER: 'Principiante',
  INTERMEDIATE: 'Intermedio',
  ADVANCED: 'Avanzado',
  EXPERT: 'Experto',
  PROFESSIONAL: 'Profesional',
};

/** Nivel que corresponde a una cantidad de victorias oficiales. */
export function levelForWins(wins: number, t: LevelWinThresholds = DEFAULT_LEVEL_WINS): CompetitiveLevel {
  return DESCENDING.find((l) => wins >= t[l]) ?? 'BEGINNER';
}

/** Texto de origen visible en el perfil. */
export function winsSource(wins: number) {
  return `${wins} ${wins === 1 ? 'victoria oficial' : 'victorias oficiales'}`;
}

/** Umbrales vigentes (ajustes de la plataforma) o los de por defecto. */
export async function levelWinThresholds(db: Db): Promise<LevelWinThresholds> {
  const s = await db.platformSetting.findUnique({ where: { id: 'default' } });
  if (!s) return DEFAULT_LEVEL_WINS;
  return {
    INTERMEDIATE: s.levelIntermediateWins,
    ADVANCED: s.levelAdvancedWins,
    EXPERT: s.levelExpertWins,
    PROFESSIONAL: s.levelProfessionalWins,
  };
}

/** Tabla pública de criterios: victorias necesarias por nivel, de menor a mayor. */
export function levelCriteria(t: LevelWinThresholds) {
  return [
    { level: 'BEGINNER' as const, wins: 0 },
    ...[...DESCENDING].reverse().map((level) => ({ level, wins: t[level] })),
  ];
}

/**
 * Sube el nivel de los perfiles gamer según sus victorias oficiales en ese videojuego (torneos y salas
 * finalizados). Nunca baja un nivel. Un ascenso deja el nivel como PLATFORM_VERIFIED, queda en
 * `player_game_history` y se notifica al jugador. EXTERNAL_VERIFIED (validado por SUPERADMIN) se conserva
 * salvo que las victorias justifiquen un nivel mayor.
 */
export async function syncPlayerLevels(db: Db, playerIds: string[]) {
  if (!playerIds.length) return [];
  // Consultas secuenciales: puede ejecutarse dentro de una transacción (una sola conexión)
  const thresholds = await levelWinThresholds(db);
  const profiles = await db.playerGameProfile.findMany({
    where: { playerId: { in: playerIds }, isActive: true },
    include: { rank: { select: { rankName: true } }, game: { select: { name: true } }, player: { select: { userId: true } } },
  });
  const stats = await db.playerGameStatistics.findMany({ where: { playerId: { in: playerIds } }, select: { playerId: true, gameId: true, wins: true } });
  const promoted: { playerId: string; gameId: string; level: CompetitiveLevel }[] = [];

  for (const p of profiles) {
    const wins = stats.find((x) => x.playerId === p.playerId && x.gameId === p.gameId)?.wins ?? 0;
    const target = levelForWins(wins, thresholds);
    const source = winsSource(wins);

    if (levelIndex(target) > levelIndex(p.competitiveLevel)) {
      await db.playerGameProfile.update({
        where: { id: p.id },
        data: { competitiveLevel: target, verificationType: 'PLATFORM_VERIFIED', verificationSource: source, verifiedAt: new Date() },
      });
      await db.playerGameHistory.create({
        data: {
          playerId: p.playerId,
          gameId: p.gameId,
          previousLevel: p.competitiveLevel,
          newLevel: target,
          previousRank: p.rank?.rankName ?? null,
          newRank: p.rank?.rankName ?? null,
          source: 'PLATFORM_VERIFIED',
        },
      });
      if (p.player.userId) {
        await db.notification.create({
          data: {
            userId: p.player.userId,
            type: 'LEVEL_UP',
            title: `¡Subiste a ${LEVEL_NAME[target]} en ${p.game.name}!`,
            body: `Alcanzaste ${source}. Tu nuevo nivel ya se muestra en tu perfil.`,
            link: '/dashboard/juegos',
            data: { gameId: p.gameId, level: target, wins },
          },
        });
      }
      promoted.push({ playerId: p.playerId, gameId: p.gameId, level: target });
    } else if (p.verificationType !== 'EXTERNAL_VERIFIED' && (p.verificationType !== 'PLATFORM_VERIFIED' || p.verificationSource !== source)) {
      // Mismo nivel: solo se actualiza el respaldo visible (cantidad de victorias)
      await db.playerGameProfile.update({
        where: { id: p.id },
        data: { verificationType: 'PLATFORM_VERIFIED', verificationSource: source, ...(p.verifiedAt ? {} : { verifiedAt: new Date() }) },
      });
    }
  }
  return promoted;
}
