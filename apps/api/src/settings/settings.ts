import { Body, Controller, Get, Global, Injectable, Module, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuthUser, CurrentUser, Public, Roles } from '../common/decorators/auth.decorators.js';
import type { TournamentMode } from '../generated/prisma/client.js';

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
}

/** Ajustes globales de la plataforma (fila única). Hoy: tiempo límite de las salas por modalidad. */
@Injectable()
export class PlatformSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get() {
    const s = await this.prisma.platformSetting.upsert({ where: { id: ID }, update: {}, create: { id: ID } });
    return { lobbyIndividualMinutes: s.lobbyIndividualMinutes, lobbyTeamMinutes: s.lobbyTeamMinutes, updatedAt: s.updatedAt };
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
    const data = {
      ...(dto.lobbyIndividualMinutes !== undefined ? { lobbyIndividualMinutes: dto.lobbyIndividualMinutes } : {}),
      ...(dto.lobbyTeamMinutes !== undefined ? { lobbyTeamMinutes: dto.lobbyTeamMinutes } : {}),
      updatedById: user.id,
    };
    await this.prisma.platformSetting.update({ where: { id: ID }, data });
    const after = await this.get();
    await this.audit.log({
      actorId: user.id,
      action: 'PLATFORM_SETTINGS_UPDATED',
      entityType: 'PlatformSetting',
      entityId: ID,
      before: { lobbyIndividualMinutes: before.lobbyIndividualMinutes, lobbyTeamMinutes: before.lobbyTeamMinutes },
      after: { lobbyIndividualMinutes: after.lobbyIndividualMinutes, lobbyTeamMinutes: after.lobbyTeamMinutes },
    });
    return after;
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
