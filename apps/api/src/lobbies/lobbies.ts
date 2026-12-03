import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  OnModuleInit,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { AuthUser, CurrentUser } from '../common/decorators/auth.decorators.js';

export class LobbyMessageDto {
  @ApiProperty({ minLength: 1, maxLength: 500 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 500, { message: 'El mensaje debe tener entre 1 y 500 caracteres' })
  body: string;
}

const HISTORY = 100;

const messageSelect = {
  id: true,
  body: true,
  createdAt: true,
  userId: true,
  user: { select: { username: true, profile: { select: { avatarUrl: true } } } },
} as const;

type Role = 'ORGANIZER' | 'PARTICIPANT' | 'ADMIN';

/** La sala admite mensajes hasta que se finaliza, se cancela o vence su tiempo límite. */
const isOpen = (l: { status: string; lobbyClosesAt: Date | null }) =>
  l.status !== 'CANCELLED' && l.status !== 'FINISHED' && (!l.lobbyClosesAt || l.lobbyClosesAt.getTime() > Date.now());

/**
 * Chat de las salas (lobbies). Es privado: solo el equipo del organizador, los participantes aprobados
 * (en salas por equipos, todos los integrantes actuales) y SUPERADMIN. La sala de socket `lobby:{id}`
 * aplica la misma verificación antes de unir al usuario.
 */
@Injectable()
export class LobbyChatService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit() {
    this.realtime.setLobbyAuthorizer(async (userId, lobbyId) => {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, username: true, role: true, status: true } });
      if (!user || user.status !== 'ACTIVE') return false;
      try {
        await this.access(user, lobbyId);
        return true;
      } catch {
        return false;
      }
    });
  }

  async access(user: AuthUser, lobbyId: string) {
    const lobby = await this.prisma.tournament.findUnique({
      where: { id: lobbyId },
      select: { id: true, isLobby: true, status: true, organizerId: true, lobbyClosesAt: true },
    });
    if (!lobby || !lobby.isLobby) throw new NotFoundException('Sala no encontrada');
    const staff = await this.prisma.organizerMember.findUnique({
      where: { organizerId_userId: { organizerId: lobby.organizerId, userId: user.id } },
      select: { id: true },
    });
    let role: Role | null = staff ? 'ORGANIZER' : user.role === 'SUPERADMIN' ? 'ADMIN' : null;
    if (!role) {
      const reg = await this.prisma.tournamentRegistration.findFirst({
        where: {
          tournamentId: lobby.id,
          status: 'APPROVED',
          OR: [
            { player: { userId: user.id } },
            { team: { ownerId: user.id } },
            { team: { members: { some: { leftAt: null, player: { userId: user.id } } } } },
          ],
        },
        select: { id: true },
      });
      if (reg) role = 'PARTICIPANT';
    }
    if (!role) throw new ForbiddenException('El chat de la sala es solo para los participantes confirmados y el organizador');
    return { lobby, role };
  }

  private async staffIds(organizerId: string) {
    const rows = await this.prisma.organizerMember.findMany({ where: { organizerId }, select: { userId: true } });
    return new Set(rows.map((r) => r.userId));
  }

  private toMessage(m: { id: string; body: string; createdAt: Date; userId: string; user: { username: string; profile: { avatarUrl: string | null } | null } }, staff: Set<string>) {
    return {
      id: m.id,
      body: m.body,
      createdAt: m.createdAt,
      author: { id: m.userId, username: m.user.username, avatarUrl: m.user.profile?.avatarUrl ?? null, isOrganizer: staff.has(m.userId) },
    };
  }

  async history(user: AuthUser, lobbyId: string) {
    const { lobby, role } = await this.access(user, lobbyId);
    const [rows, staff] = await Promise.all([
      this.prisma.lobbyMessage.findMany({
        where: { tournamentId: lobby.id },
        orderBy: { createdAt: 'desc' },
        take: HISTORY,
        select: messageSelect,
      }),
      this.staffIds(lobby.organizerId),
    ]);
    return {
      role,
      canPost: isOpen(lobby),
      messages: rows.reverse().map((m) => this.toMessage(m, staff)),
    };
  }

  async post(user: AuthUser, lobbyId: string, dto: LobbyMessageDto) {
    const { lobby } = await this.access(user, lobbyId);
    if (!isOpen(lobby)) throw new BadRequestException('La sala está cerrada: el chat es de solo lectura');
    const created = await this.prisma.lobbyMessage.create({
      data: { tournamentId: lobby.id, userId: user.id, body: dto.body },
      select: messageSelect,
    });
    const message = this.toMessage(created, await this.staffIds(lobby.organizerId));
    this.realtime.emitToLobby(lobby.id, 'lobby:message', message);
    return message;
  }
}

@ApiTags('Salas')
@ApiBearerAuth()
@Controller('tournaments/:id/chat')
export class LobbyChatController {
  constructor(private readonly service: LobbyChatService) {}

  @Get()
  history(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.history(user, id);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post()
  post(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LobbyMessageDto) {
    return this.service.post(user, id, dto);
  }
}

@Module({ controllers: [LobbyChatController], providers: [LobbyChatService] })
export class LobbiesModule {}
