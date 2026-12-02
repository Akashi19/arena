/**
 * Salas (lobbies): partidas de única vez entre 2 participantes, fuera de los listados de torneos, con chat privado.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { randomBytes } from 'node:crypto';
import type { Socket } from 'socket.io';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RealtimeGateway } from '../src/realtime/realtime.gateway.js';

let app: NestExpressApplication;
let http: ReturnType<typeof request>;
let gameId: string;
const run = randomBytes(3).toString('hex');

async function register(name: string, asOrganizer = true) {
  const username = `${name}_${run}_${randomBytes(2).toString('hex')}`;
  const res = await http
    .post('/api/auth/register')
    .send({ firstName: 'Test', lastName: name, username, email: `${username}@test.dev`, password: 'Prueba2026x', country: 'PE', city: 'Lima', asOrganizer })
    .expect(201);
  return { token: res.body.accessToken as string, username, id: res.body.user?.id as string | undefined, auth: { authorization: `Bearer ${res.body.accessToken}` } };
}

function lobbyPayload(overrides: Record<string, unknown> = {}) {
  const start = new Date(Date.now() + 3 * 864e5);
  return {
    name: `Sala ${randomBytes(2).toString('hex')}`,
    category: 'ESPORT',
    gameId,
    startsAt: start.toISOString(),
    registrationDeadline: new Date(start.getTime() - 3600e3).toISOString(),
    mode: 'INDIVIDUAL',
    isOnline: true,
    lobby: true,
    ...overrides,
  };
}

/** Socket simulado para probar la autorización de la sala `lobby:{id}` del gateway. */
function fakeSocket(userId?: string) {
  const rooms = new Set<string>();
  return {
    rooms,
    data: { userId },
    join: async (room: string) => void rooms.add(room),
    leave: async (room: string) => void rooms.delete(room),
  } as unknown as Socket & { rooms: Set<string> };
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  http = request(app.getHttpServer());
  gameId = (await app.get(PrismaService).game.findUniqueOrThrow({ where: { slug: 'valorant' } })).id;
});

afterAll(async () => {
  await app?.close();
});

describe('Salas (lobbies)', () => {
  it('se crean con cupo 2 y un único encuentro, no puntúan y no aparecen entre los torneos', async () => {
    const org = await register('lobbyorg');
    const created = await http
      .post('/api/tournaments')
      .set(org.auth)
      .send(lobbyPayload({ maxParticipants: 16, format: 'GROUPS', groupCount: 4, competitionName: 'Liga ignorada', prize: '20 USD' }))
      .expect(201);
    expect(created.body).toMatchObject({ isLobby: true, maxParticipants: 2, format: 'SINGLE_ELIMINATION', isRanked: false, competitionId: null, groupCount: null });

    // La forma de una sala no se puede cambiar
    await http.patch(`/api/tournaments/${created.body.id}`).set(org.auth).send({ maxParticipants: 4 }).expect(400);
    await http.patch(`/api/tournaments/${created.body.id}`).set(org.auth).send({ format: 'ROUND_ROBIN' }).expect(400);
    await http.patch(`/api/tournaments/${created.body.id}`).set(org.auth).send({ name: 'Sala renombrada' }).expect(200);

    const tournaments = await http.get('/api/tournaments').query({ organizer: org.username }).expect(200);
    expect(tournaments.body.items).toHaveLength(0);
    const lobbies = await http.get('/api/tournaments').query({ organizer: org.username, lobby: 'true' }).expect(200);
    expect(lobbies.body.items.map((i: { id: string }) => i.id)).toEqual([created.body.id]);
    expect(lobbies.body.items[0]).toMatchObject({ isLobby: true, spotsLeft: 2 });

    const home = await http.get('/api/home').expect(200);
    expect(home.body.upcoming.some((t: { id: string }) => t.id === created.body.id)).toBe(false);

    const mine = await http.get('/api/me/tournaments').query({ lobby: 'true' }).set(org.auth).expect(200);
    expect(mine.body.items.map((i: { id: string }) => i.id)).toEqual([created.body.id]);
    const mineTournaments = await http.get('/api/me/tournaments').query({ lobby: 'false' }).set(org.auth).expect(200);
    expect(mineTournaments.body.items).toHaveLength(0);
  });

  it('solo 2 inscritos; el chat es privado para participantes aprobados y el organizador', async () => {
    const org = await register('chatorg');
    const p1 = await register('chatp1', false);
    const p2 = await register('chatp2', false);
    const p3 = await register('chatp3', false);
    const outsider = await register('chatout', false);

    const lobby = await http.post('/api/tournaments').set(org.auth).send(lobbyPayload());
    expect(lobby.status, JSON.stringify(lobby.body)).toBe(201);
    const id = lobby.body.id as string;

    const regs = [];
    for (const p of [p1, p2]) {
      regs.push((await http.post(`/api/tournaments/${id}/registrations`).set(p.auth).send({ acceptRules: true }).expect(201)).body.id as string);
    }
    // Un pendiente todavía no tiene acceso al chat
    await http.get(`/api/tournaments/${id}/chat`).set(p1.auth).expect(403);
    for (const r of regs) await http.patch(`/api/registrations/${r}`).set(org.auth).send({ status: 'APPROVED' }).expect(200);
    // Cupo completo: un tercero ya no entra
    await http.post(`/api/tournaments/${id}/registrations`).set(p3.auth).send({ acceptRules: true }).expect(400);

    await http.get(`/api/tournaments/${id}/chat`).expect(401);
    await http.get(`/api/tournaments/${id}/chat`).set(outsider.auth).expect(403);
    await http.post(`/api/tournaments/${id}/chat`).set(outsider.auth).send({ body: 'hola' }).expect(403);

    await http.post(`/api/tournaments/${id}/chat`).set(p1.auth).send({ body: '   ' }).expect(400);
    await http.post(`/api/tournaments/${id}/chat`).set(p1.auth).send({ body: 'x'.repeat(501) }).expect(400);
    const m1 = await http.post(`/api/tournaments/${id}/chat`).set(p1.auth).send({ body: '  ¿Listos a las 20:00?  ' }).expect(201);
    expect(m1.body).toMatchObject({ body: '¿Listos a las 20:00?', author: { username: p1.username, isOrganizer: false } });
    const m2 = await http.post(`/api/tournaments/${id}/chat`).set(org.auth).send({ body: 'El código de la sala es ARENA1' }).expect(201);
    expect(m2.body.author).toMatchObject({ username: org.username, isOrganizer: true });

    const history = await http.get(`/api/tournaments/${id}/chat`).set(p2.auth).expect(200);
    expect(history.body).toMatchObject({ role: 'PARTICIPANT', canPost: true });
    expect(history.body.messages.map((m: { body: string }) => m.body)).toEqual(['¿Listos a las 20:00?', 'El código de la sala es ARENA1']);
    expect((await http.get(`/api/tournaments/${id}/chat`).set(org.auth).expect(200)).body.role).toBe('ORGANIZER');

    // Sala de socket: solo se une quien tiene acceso al chat
    const prisma = app.get(PrismaService);
    const gateway = app.get(RealtimeGateway);
    const userId = async (username: string) => (await prisma.user.findUniqueOrThrow({ where: { username } })).id;
    const ok = fakeSocket(await userId(p2.username));
    expect(await gateway.joinLobby(ok, id)).toEqual({ ok: true });
    expect(ok.rooms.has(`lobby:${id}`)).toBe(true);
    const denied = fakeSocket(await userId(outsider.username));
    expect(await gateway.joinLobby(denied, id)).toEqual({ ok: false });
    expect(denied.rooms.size).toBe(0);
    expect(await gateway.joinLobby(fakeSocket(), id)).toEqual({ ok: false });

    // El encuentro único se juega como una final
    await http.patch(`/api/tournaments/${id}/status`).set(org.auth).send({ status: 'IN_PROGRESS' }).expect(200);
    await http.post(`/api/tournaments/${id}/fixture`).set(org.auth).send({}).expect(201);
    const fx = await http.get(`/api/tournaments/${id}/fixture`).expect(200);
    expect(fx.body.matches).toHaveLength(1);
    await http.post(`/api/matches/${fx.body.matches[0].id}/result`).set(org.auth).send({ score1: 2, score2: 0 }).expect(201);

    // Una sala cancelada queda de solo lectura
    await http.post(`/api/tournaments/${id}/cancel`).set(org.auth).send({ reason: 'Prueba de cierre' }).expect(201);
    await http.post(`/api/tournaments/${id}/chat`).set(p1.auth).send({ body: 'tarde' }).expect(400);
    expect((await http.get(`/api/tournaments/${id}/chat`).set(p1.auth).expect(200)).body.canPost).toBe(false);
  });

  it('el chat no existe para partidas de torneo', async () => {
    const org = await register('nochat');
    const start = new Date(Date.now() + 3 * 864e5);
    const t = await http
      .post('/api/tournaments')
      .set(org.auth)
      .send({ ...lobbyPayload(), lobby: false, maxParticipants: 8, format: 'SINGLE_ELIMINATION', startsAt: start.toISOString() })
      .expect(201);
    expect(t.body.isLobby).toBe(false);
    await http.get(`/api/tournaments/${t.body.id}/chat`).set(org.auth).expect(404);
  });
});
