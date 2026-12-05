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
import { TournamentsService } from '../src/tournaments/tournaments.service.js';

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

  it('el administrador configura el tiempo límite por modalidad y cada sala guarda su hora de cierre', async () => {
    const login = await http.post('/api/auth/login').send({ identifier: 'superadmin', password: 'Arena2026demo' }).expect(200);
    const admin = { authorization: `Bearer ${login.body.accessToken}` };
    const org = await register('limitorg');
    await http.patch('/api/admin/settings').set(org.auth).send({ lobbyIndividualMinutes: 45 }).expect(403);
    await http.patch('/api/admin/settings').set(admin).send({ lobbyIndividualMinutes: 2 }).expect(400);
    try {
      await http.patch('/api/admin/settings').set(admin).send({ lobbyIndividualMinutes: 45, lobbyTeamMinutes: 90 }).expect(200);
      expect((await http.get('/api/settings/lobbies').expect(200)).body).toEqual({ individualMinutes: 45, teamMinutes: 90 });

      const solo = await http.post('/api/tournaments').set(org.auth).send(lobbyPayload()).expect(201);
      const team = await http.post('/api/tournaments').set(org.auth).send(lobbyPayload({ mode: 'TEAM' })).expect(201);
      const minutes = (t: { startsAt: string; lobbyClosesAt: string }) => (Date.parse(t.lobbyClosesAt) - Date.parse(t.startsAt)) / 60_000;
      expect(minutes(solo.body)).toBe(45);
      expect(minutes(team.body)).toBe(90);

      // Al mover la hora de inicio, la hora de cierre se recalcula
      const later = new Date(Date.parse(solo.body.startsAt) + 3600e3);
      const moved = await http.patch(`/api/tournaments/${solo.body.id}`).set(org.auth).send({ startsAt: later.toISOString() }).expect(200);
      expect(minutes(moved.body)).toBe(45);
      expect((await http.get(`/api/tournaments/${solo.body.slug}`).expect(200)).body.lobbyClosesAt).toBe(moved.body.lobbyClosesAt);

      // Los torneos no tienen tiempo límite
      const other = await register('limitorg2');
      const t = await http.post('/api/tournaments').set(other.auth).send({ ...lobbyPayload(), lobby: false, maxParticipants: 8, format: 'SINGLE_ELIMINATION' }).expect(201);
      expect(t.body.lobbyClosesAt).toBeNull();
    } finally {
      await http.patch('/api/admin/settings').set(admin).send({ lobbyIndividualMinutes: 30, lobbyTeamMinutes: 90 }).expect(200);
    }
  });

  it('al vencer el tiempo límite la sala se cierra: con resultado queda finalizada, sin resultado se cancela', async () => {
    const prisma = app.get(PrismaService);
    const service = app.get(TournamentsService);
    const org = await register('closeorg');

    async function readyLobby() {
      const id = (await http.post('/api/tournaments').set(org.auth).send(lobbyPayload()).expect(201)).body.id as string;
      for (const name of ['closep1', 'closep2']) {
        const p = await register(name, false);
        const reg = await http.post(`/api/tournaments/${id}/registrations`).set(p.auth).send({ acceptRules: true }).expect(201);
        await http.patch(`/api/registrations/${reg.body.id}`).set(org.auth).send({ status: 'APPROVED' }).expect(200);
      }
      return id;
    }
    const expire = (id: string) =>
      prisma.tournament.update({ where: { id }, data: { registrationDeadline: new Date(Date.now() - 2 * 3600e3), startsAt: new Date(Date.now() - 31 * 60_000), lobbyClosesAt: new Date(Date.now() - 60_000) } });

    // 1) En curso con resultado → finalizada
    const played = await readyLobby();
    await http.patch(`/api/tournaments/${played}/status`).set(org.auth).send({ status: 'IN_PROGRESS' }).expect(200);
    await http.post(`/api/tournaments/${played}/fixture`).set(org.auth).send({}).expect(201);
    const fx = await http.get(`/api/tournaments/${played}/fixture`).expect(200);
    await http.post(`/api/matches/${fx.body.matches[0].id}/result`).set(org.auth).send({ score1: 1, score2: 0 }).expect(201);
    // 2) En curso sin resultado → cancelada
    const unplayed = await readyLobby();
    await http.patch(`/api/tournaments/${unplayed}/status`).set(org.auth).send({ status: 'IN_PROGRESS' }).expect(200);
    await http.post(`/api/tournaments/${unplayed}/fixture`).set(org.auth).send({}).expect(201);
    // 3) Nunca empezó → cancelada
    const org2 = await register('closeorg2');
    const idle = (await http.post('/api/tournaments').set(org2.auth).send(lobbyPayload()).expect(201)).body.id as string;
    // 4) Todavía en tiempo → sigue abierta
    const onTime = (await http.post('/api/tournaments').set(org2.auth).send(lobbyPayload()).expect(201)).body.id as string;

    for (const id of [played, unplayed, idle]) await expire(id);
    expect(await service.closeExpiredLobbies()).toBeGreaterThanOrEqual(3);

    const state = async (id: string) =>
      prisma.tournament.findUniqueOrThrow({ where: { id }, select: { status: true, cancelledReason: true, cancellationJustified: true } });
    expect(await state(played)).toMatchObject({ status: 'FINISHED', cancelledReason: null });
    for (const id of [unplayed, idle]) {
      const s = await state(id);
      expect(s).toMatchObject({ status: 'CANCELLED', cancellationJustified: true });
      expect(s.cancelledReason).toContain('tiempo límite');
    }
    expect((await state(onTime)).status).toBe('OPEN');

    // Una sala cerrada (incluso finalizada) deja el chat en solo lectura
    const chat = await http.get(`/api/tournaments/${played}/chat`).set(org.auth).expect(200);
    expect(chat.body.canPost).toBe(false);
    await http.post(`/api/tournaments/${played}/chat`).set(org.auth).send({ body: 'tarde' }).expect(400);
    // Idempotente: una segunda pasada no vuelve a cerrar las mismas salas
    await service.closeExpiredLobbies();
    expect((await state(played)).status).toBe('FINISHED');
  });

  it('el administrador configura el WhatsApp de contacto de la página principal', async () => {
    const login = await http.post('/api/auth/login').send({ identifier: 'superadmin', password: 'Arena2026demo' }).expect(200);
    const admin = { authorization: `Bearer ${login.body.accessToken}` };
    const org = await register('waorg');
    await http.patch('/api/admin/settings').set(org.auth).send({ whatsappNumber: '51987654321' }).expect(403);
    await http.patch('/api/admin/settings').set(admin).send({ whatsappNumber: '12345' }).expect(400);
    await http.patch('/api/admin/settings').set(admin).send({ whatsappNumber: '+0 987' }).expect(400);
    await http.patch('/api/admin/settings').set(admin).send({ whatsappMessage: 'x'.repeat(201) }).expect(400);
    try {
      const saved = await http.patch('/api/admin/settings').set(admin).send({ whatsappNumber: '+51 987-654-321', whatsappMessage: '  Hola, quiero información  ' }).expect(200);
      expect(saved.body).toMatchObject({ whatsappNumber: '51987654321', whatsappMessage: 'Hola, quiero información' });
      expect((await http.get('/api/settings/contact').expect(200)).body).toEqual({ whatsappNumber: '51987654321', whatsappMessage: 'Hola, quiero información' });
      // Otros ajustes no borran el número
      await http.patch('/api/admin/settings').set(admin).send({ lobbyIndividualMinutes: 30 }).expect(200);
      expect((await http.get('/api/settings/contact').expect(200)).body.whatsappNumber).toBe('51987654321');
    } finally {
      await http.patch('/api/admin/settings').set(admin).send({ whatsappNumber: '', whatsappMessage: '' }).expect(200);
    }
    expect((await http.get('/api/settings/contact').expect(200)).body).toEqual({ whatsappNumber: null, whatsappMessage: null });
  });
});
