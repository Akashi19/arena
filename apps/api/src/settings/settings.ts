import { BadRequestException, Body, Controller, Get, Global, Injectable, Module, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuthUser, CurrentUser, Public, Roles } from '../common/decorators/auth.decorators.js';
import type { TournamentMode } from '../generated/prisma/client.js';
import { levelCriteria, levelWinThresholds, syncPlayerLevels } from '../players/levels.js';

const ID = 'default';
/** Límites razonables para el tiempo de una sala: de 5 minutos a 24 horas. */
export const LOBBY_MINUTES_MIN = 5;
export const LOBBY_MINUTES_MAX = 1440;

export class UpdatePlatformSettingsDto {
  @ApiProperty({ required: false, minimum: LOBBY_MINUTES_MIN, maximum: LOBBY_MINUTES_MAX, description: 'Tiempo límite de las salas 1 vs 1 (minutos)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(LOBBY_MINUTES_MIN)
  @Max(LOBBY_MINUTES_MAX)
  lobbyIndividualMinutes?: number;

  @ApiProperty({ required: false, minimum: LOBBY_MINUTES_MIN, maximum: LOBBY_MINUTES_MAX, description: 'Tiempo límite de las salas por equipos (minutos)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(LOBBY_MINUTES_MIN)
  @Max(LOBBY_MINUTES_MAX)
  lobbyTeamMinutes?: number;

  @ApiProperty({ required: false, minimum: 1, maximum: 100000, description: 'Victorias para pasar a Intermedio' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  levelIntermediateWins?: number;

  @ApiProperty({ required: false, minimum: 1, maximum: 100000, description: 'Victorias para pasar a Avanzado' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  levelAdvancedWins?: number;

  @ApiProperty({ required: false, minimum: 1, maximum: 100000, description: 'Victorias para pasar a Experto' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  levelExpertWins?: number;

  @ApiProperty({ required: false, minimum: 1, maximum: 100000, description: 'Victorias para pasar a Profesional' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  levelProfessionalWins?: number;

  @ApiProperty({ required: false, nullable: true, description: 'WhatsApp de contacto en formato internacional, p. ej. 51987654321 (vacío = sin botón)' })
  @IsOptional()
  // Se aceptan espacios, guiones, paréntesis y "+"; se guarda solo con dígitos. Vacío quita el botón.
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s\-().+]/g, '') || null : value))
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @Matches(/^[1-9]\d{7,14}$/, { message: 'El número de WhatsApp debe incluir el código de país y tener entre 8 y 15 dígitos' })
  whatsappNumber?: string | null;

  @ApiProperty({ required: false, nullable: true, maxLength: 200, description: 'Mensaje inicial del chat de WhatsApp' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(200, { message: 'El mensaje de WhatsApp admite hasta 200 caracteres' })
  whatsappMessage?: string | null;
}

const LEVEL_FIELDS = ['levelIntermediateWins', 'levelAdvancedWins', 'levelExpertWins', 'levelProfessionalWins'] as const;

/** Ajustes globales de la plataforma (fila única): tiempo límite de las salas y victorias por nivel. */
@Injectable()
export class PlatformSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get() {
    const s = await this.prisma.platformSetting.upsert({ where: { id: ID }, update: {}, create: { id: ID } });
    return {
      lobbyIndividualMinutes: s.lobbyIndividualMinutes,
      lobbyTeamMinutes: s.lobbyTeamMinutes,
      levelIntermediateWins: s.levelIntermediateWins,
      levelAdvancedWins: s.levelAdvancedWins,
      levelExpertWins: s.levelExpertWins,
      levelProfessionalWins: s.levelProfessionalWins,
      whatsappNumber: s.whatsappNumber,
      whatsappMessage: s.whatsappMessage,
      updatedAt: s.updatedAt,
    };
  }

  async lobbyMinutes(mode: TournamentMode) {
    const s = await this.get();
    return mode === 'TEAM' ? s.lobbyTeamMinutes : s.lobbyIndividualMinutes;
  }

  /** Hora de cierre de una sala: inicio + tiempo límite de su modalidad. */
  async lobbyClosesAt(startsAt: Date, mode: TournamentMode) {
    return new Date(startsAt.getTime() + (await this.lobbyMinutes(mode)) * 60_000);
  }

  async update(user: AuthUser, dto: UpdatePlatformSettingsDto) {
    const before = await this.get();
    const next = { ...before, ...Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) };
    // Cada nivel exige más victorias que el anterior
    for (let i = 1; i < LEVEL_FIELDS.length; i++) {
      if (next[LEVEL_FIELDS[i]] <= next[LEVEL_FIELDS[i - 1]]) {
        throw new BadRequestException('Cada nivel debe exigir más victorias que el anterior (Intermedio < Avanzado < Experto < Profesional)');
      }
    }
    const data = {
      lobbyIndividualMinutes: next.lobbyIndividualMinutes,
      lobbyTeamMinutes: next.lobbyTeamMinutes,
      levelIntermediateWins: next.levelIntermediateWins,
      levelAdvancedWins: next.levelAdvancedWins,
      levelExpertWins: next.levelExpertWins,
      levelProfessionalWins: next.levelProfessionalWins,
      whatsappNumber: next.whatsappNumber,
      whatsappMessage: next.whatsappMessage,
      updatedById: user.id,
    };
    await this.prisma.platformSetting.update({ where: { id: ID }, data });
    const after = await this.get();
    // Si bajó algún umbral, los jugadores que ya lo cumplen suben de inmediato (nunca se baja un nivel)
    if (LEVEL_FIELDS.some((f) => after[f] < before[f])) await this.promoteAll();
    await this.audit.log({
      actorId: user.id,
      action: 'PLATFORM_SETTINGS_UPDATED',
      entityType: 'PlatformSetting',
      entityId: ID,
      before: { ...before, updatedAt: undefined },
      after: { ...after, updatedAt: undefined },
    });
    return after;
  }

  /** Victorias necesarias por nivel (tabla pública). */
  async levelCriteria() {
    return levelCriteria(await levelWinThresholds(this.prisma));
  }

  private async promoteAll() {
    const rows = await this.prisma.playerGameStatistics.findMany({ where: { wins: { gt: 0 } }, select: { playerId: true }, distinct: ['playerId'] });
    const ids = rows.map((r) => r.playerId);
    for (let i = 0; i < ids.length; i += 200) await syncPlayerLevels(this.prisma, ids.slice(i, i + 200));
  }
}

@ApiTags('Ajustes')
@Controller()
export class PlatformSettingsController {
  constructor(private readonly service: PlatformSettingsService) {}

  /** Tiempo límite vigente de las salas (público: se muestra en las condiciones de cada sala). */
  @Public()
  @Get('settings/lobbies')
  async lobbies() {
    const s = await this.service.get();
    return { individualMinutes: s.lobbyIndividualMinutes, teamMinutes: s.lobbyTeamMinutes };
  }

  /** Contacto por WhatsApp de la página principal (público; sin número no se muestra el botón). */
  @Public()
  @Get('settings/contact')
  async contact() {
    const s = await this.service.get();
    return { whatsappNumber: s.whatsappNumber, whatsappMessage: s.whatsappMessage };
  }

  /** Victorias oficiales necesarias para cada nivel (público). */
  @Public()
  @Get('settings/levels')
  levels() {
    return this.service.levelCriteria();
  }

  @ApiBearerAuth()
  @Roles('SUPERADMIN')
  @Get('admin/settings')
  get() {
    return this.service.get();
  }

  @ApiBearerAuth()
  @Roles('SUPERADMIN')
  @Patch('admin/settings')
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdatePlatformSettingsDto) {
    return this.service.update(user, dto);
  }
}

@Global()
@Module({ controllers: [PlatformSettingsController], providers: [PlatformSettingsService], exports: [PlatformSettingsService] })
export class PlatformSettingsModule {}
