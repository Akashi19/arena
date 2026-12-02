'use client';

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { MessagesSquare, Send, ShieldCheck } from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import { loadLobbyChatAction, sendLobbyMessageAction } from '@/app/actions';
import type { LobbyChat, LobbyMessage } from '@/lib/types';
import { Avatar } from './ui';

const API_PUBLIC = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4100';
const POLL_MS = 10_000;

function merge(list: LobbyMessage[], incoming: LobbyMessage[]) {
  const seen = new Set(list.map((m) => m.id));
  const next = [...list, ...incoming.filter((m) => !seen.has(m.id))];
  return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

// Las horas dependen de la zona horaria del navegador: solo se pintan en el cliente (evita errores de hidratación)
const noop = () => () => {};
const useIsClient = () => useSyncExternalStore(noop, () => true, () => false);

const time = (iso: string) => new Date(iso).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
const day = (iso: string) => new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short' });

/**
 * Chat privado de la sala: participantes aprobados y organizador. Recibe los mensajes por WebSocket
 * (sala `lobby:{id}` con verificación de acceso); si el socket no puede unirse, consulta cada 10 s.
 */
export function LobbyChatPanel({ lobbyId, token, me, initial }: { lobbyId: string; token: string | null; me: string; initial: LobbyChat }) {
  const [messages, setMessages] = useState(initial.messages);
  const [canPost, setCanPost] = useState(initial.canPost);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [pending, startTransition] = useTransition();
  const listRef = useRef<HTMLOListElement>(null);
  const isClient = useIsClient();

  // Socket propio (autenticado) para no depender del token con que se abrió el de notificaciones
  useEffect(() => {
    if (!token) return;
    const s: Socket = io(`${API_PUBLIC}/realtime`, { transports: ['websocket'], auth: { token } });
    const join = () =>
      s.emit('lobby:join', lobbyId, (ack?: { ok: boolean }) => {
        setLive(!!ack?.ok);
      });
    const onMessage = (m: LobbyMessage) => setMessages((list) => merge(list, [m]));
    s.on('connect', join);
    s.on('disconnect', () => setLive(false));
    s.on('lobby:message', onMessage);
    return () => {
      s.emit('lobby:leave', lobbyId);
      s.disconnect();
    };
  }, [lobbyId, token]);

  // Respaldo sin tiempo real (token vencido, red que bloquea WebSockets…)
  useEffect(() => {
    if (live) return;
    const timer = setInterval(async () => {
      const res = await loadLobbyChatAction(lobbyId);
      if ('chat' in res) {
        setMessages((list) => merge(list, res.chat.messages));
        setCanPost(res.chat.canPost);
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [live, lobbyId]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || pending) return;
    setError(null);
    startTransition(async () => {
      const res = await sendLobbyMessageAction(lobbyId, body);
      if ('message' in res) {
        setMessages((list) => merge(list, [res.message]));
        setText('');
      } else setError(res.error);
    });
  };

  return (
    <section className="card flex flex-col p-0" aria-labelledby="lobby-chat-title">
      <div className="flex items-center gap-2 border-b border-line px-5 py-3">
        <MessagesSquare className="size-5 text-neon" />
        <h2 id="lobby-chat-title" className="text-xl font-bold uppercase">Chat de la sala</h2>
        <span className={`ml-auto flex items-center gap-1.5 text-xs ${live ? 'text-lime' : 'text-muted'}`}>
          <span className={`size-2 rounded-full ${live ? 'bg-lime' : 'bg-muted'}`} aria-hidden />
          {live ? 'En vivo' : 'Actualiza cada 10 s'}
        </span>
      </div>
      <ol ref={listRef} className="max-h-[420px] min-h-40 space-y-3 overflow-y-auto px-5 py-4" aria-live="polite">
        {messages.length === 0 && <li className="py-8 text-center text-sm text-muted">Todavía no hay mensajes. Saluda a tu rival y coordinen el encuentro.</li>}
        {messages.map((m, i) => {
          const mine = m.author.username === me;
          const newDay = isClient && (i === 0 || day(messages[i - 1].createdAt) !== day(m.createdAt));
          return (
            <li key={m.id}>
              {newDay && <p className="mb-2 text-center text-[11px] uppercase tracking-wider text-muted">{day(m.createdAt)}</p>}
              <div className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
                <Avatar src={m.author.avatarUrl} name={m.author.username} size={28} />
                <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? 'bg-neon/15 text-ink' : 'bg-surface-2'}`}>
                  <p className={`mb-0.5 flex items-center gap-1 text-[11px] font-semibold ${m.author.isOrganizer ? 'text-neon-2' : 'text-muted'}`}>
                    {mine ? 'Tú' : `@${m.author.username}`}
                    {m.author.isOrganizer && (
                      <>
                        <ShieldCheck className="size-3" aria-hidden /> Organizador
                      </>
                    )}
                    {isClient && <span className="font-normal text-muted">· {time(m.createdAt)}</span>}
                  </p>
                  <p className="whitespace-pre-line break-words">{m.body}</p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {canPost ? (
        <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-3">
          <label className="sr-only" htmlFor="lobby-chat-input">Mensaje</label>
          <textarea
            id="lobby-chat-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) send(e);
            }}
            rows={1}
            maxLength={500}
            placeholder="Escribe un mensaje…"
            className="input min-h-10 flex-1 resize-none"
          />
          <button type="submit" className="btn-primary px-3" disabled={pending || !text.trim()} aria-label="Enviar mensaje">
            <Send className="size-4" />
          </button>
        </form>
      ) : (
        <p className="border-t border-line p-3 text-center text-xs text-muted">La sala fue cancelada: el chat es de solo lectura.</p>
      )}
      {error && <p className="px-3 pb-3 text-xs text-danger" role="alert">{error}</p>}
    </section>
  );
}
