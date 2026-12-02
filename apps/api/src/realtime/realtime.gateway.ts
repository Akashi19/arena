import { Global, Logger, Module } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { env } from '../config/env.js';

/**
 * WebSockets (socket.io) para actualizaciones en tiempo real:
 *  - sala `user:{id}`        notificaciones personales (requiere JWT en handshake.auth.token)
 *  - sala `tournament:{id}`  cambios de inscripciones, resultados, horarios, streams (público)
 *  - sala `lobby:{id}`       chat privado de una sala (requiere JWT y ser participante u organizador)
 *  - difusión general        `ranking:updated` { gameId } al recalcularse un ranking
 */
@WebSocketGateway({ cors: { origin: env.corsOrigins, credentials: true }, namespace: '/realtime' })
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);
  @WebSocketServer() server: Server;

  /** Lo registra el módulo de salas: decide si un usuario puede unirse al chat de una sala. */
  private lobbyAuthorizer?: (userId: string, lobbyId: string) => Promise<boolean>;

  constructor(private readonly jwt: JwtService) {}

  setLobbyAuthorizer(fn: (userId: string, lobbyId: string) => Promise<boolean>) {
    this.lobbyAuthorizer = fn;
  }

  async handleConnection(client: Socket) {
    const token = (client.handshake.auth as { token?: string } | undefined)?.token;
    if (!token) return;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; typ: string }>(token, {
        secret: env.jwt.accessSecret,
      });
      if (payload.typ === 'access') {
        (client.data as { userId?: string }).userId = payload.sub;
        await client.join(`user:${payload.sub}`);
      }
    } catch {
      this.logger.debug('Socket con token inválido: solo salas públicas');
    }
  }

  @SubscribeMessage('tournament:join')
  async joinTournament(@ConnectedSocket() client: Socket, @MessageBody() tournamentId: string) {
    if (typeof tournamentId === 'string' && /^[0-9a-f-]{36}$/i.test(tournamentId)) {
      await client.join(`tournament:${tournamentId}`);
    }
  }

  @SubscribeMessage('tournament:leave')
  async leaveTournament(@ConnectedSocket() client: Socket, @MessageBody() tournamentId: string) {
    if (typeof tournamentId === 'string') await client.leave(`tournament:${tournamentId}`);
  }

  /** Responde { ok } como acuse: false si el socket no está autenticado o no tiene acceso a la sala. */
  @SubscribeMessage('lobby:join')
  async joinLobby(@ConnectedSocket() client: Socket, @MessageBody() lobbyId: string) {
    const userId = (client.data as { userId?: string }).userId;
    if (!userId || typeof lobbyId !== 'string' || !/^[0-9a-f-]{36}$/i.test(lobbyId) || !this.lobbyAuthorizer) return { ok: false };
    if (!(await this.lobbyAuthorizer(userId, lobbyId))) return { ok: false };
    await client.join(`lobby:${lobbyId}`);
    return { ok: true };
  }

  @SubscribeMessage('lobby:leave')
  async leaveLobby(@ConnectedSocket() client: Socket, @MessageBody() lobbyId: string) {
    if (typeof lobbyId === 'string') await client.leave(`lobby:${lobbyId}`);
  }

  emitToUser(userId: string, event: string, data: unknown) {
    this.server?.to(`user:${userId}`).emit(event, data);
  }

  emitToTournament(tournamentId: string, event: string, data: unknown) {
    this.server?.to(`tournament:${tournamentId}`).emit(event, data);
  }

  emitToLobby(lobbyId: string, event: string, data: unknown) {
    this.server?.to(`lobby:${lobbyId}`).emit(event, data);
  }

  /** Difusión pública (p. ej., `ranking:updated` cuando se recalcula la clasificación de un juego). */
  broadcast(event: string, data: unknown) {
    this.server?.emit(event, data);
  }
}

@Global()
@Module({ providers: [RealtimeGateway, JwtService], exports: [RealtimeGateway] })
export class RealtimeModule {}
