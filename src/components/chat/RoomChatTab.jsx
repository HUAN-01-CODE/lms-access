import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, MessageSquare, Send, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Tooltip } from '../common/Tooltip';

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function formatDayLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const sameDay =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();
  if (sameDay) return 'Today';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function initials(name) {
  return (name || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function RoomChatTab({ room }) {
  const {
    user,
    roomMessages,
    sendRoomMessage,
    deleteRoomMessage,
    isSupabaseConfigured,
  } = useApp();

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  const messages = useMemo(() => {
    if (!room?.id) return [];
    return roomMessages
      .filter((m) => m.room_id === room.id)
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  }, [roomMessages, room?.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, room?.id]);

  if (!room) {
    return (
      <section className="ap-card p-8 text-center text-[0.9rem] text-[var(--mute)]">
        Select a course room to open live chat.
      </section>
    );
  }

  async function submitMessage() {
    if (sending || !draft.trim()) return;
    setError('');
    setSending(true);
    try {
      const res = await sendRoomMessage({ roomId: room.id, body: draft });
      if (res?.error) {
        setError(res.error);
        return;
      }
      setDraft('');
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    submitMessage();
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  }

  return (
    <section className="ap-card flex h-[min(640px,calc(100vh-220px))] min-h-[420px] flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] px-4 py-3.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="num rounded bg-[var(--navy)] px-2 py-0.5 text-[0.72rem] text-white">
            {room.code}
          </span>
          <h2 className="truncate text-[0.98rem] font-semibold text-[var(--ink)]">
            Class Chat · {room.name}
          </h2>
        </div>
        <div className="flex items-center gap-3 text-[0.78rem] text-[var(--mute)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                isSupabaseConfigured ? 'bg-[var(--ok)]' : 'bg-[var(--hl-stroke)]'
              }`}
              aria-hidden="true"
            />
            {isSupabaseConfigured ? 'Live' : 'Local preview'}
          </span>
          <span className="num">
            {messages.length} message{messages.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      <div
        role="log"
        aria-live="polite"
        aria-label={`${room.code} class chat messages`}
        className="flex-1 overflow-y-auto bg-[#FAFBFD] px-4 py-4 sm:px-6"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-10 text-center">
            <MessageSquare className="h-7 w-7 text-[var(--mute)]" strokeWidth={1.6} />
            <p className="mt-2.5 text-[0.94rem] font-semibold text-[var(--ink)]">
              No messages in {room.code} yet
            </p>
            <p className="mt-1 max-w-[44ch] text-[0.84rem] text-[var(--mute)]">
              Ask your instructor about a module page, clarify an assignment, or coordinate with classmates here.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {messages.map((msg, idx) => {
              const prev = messages[idx - 1];
              const day = formatDayLabel(msg.created_at);
              const prevDay = prev ? formatDayLabel(prev.created_at) : '';
              const showDay = day !== prevDay;

              const sameAuthor =
                !showDay &&
                prev &&
                prev.author_id === msg.author_id &&
                new Date(msg.created_at) - new Date(prev.created_at) < 5 * 60 * 1000;

              const isOwn = msg.author_id === user?.id;
              const isStaff = msg.author_role === 'teacher' || msg.author_role === 'admin';
              const canDelete =
                isOwn || user?.role === 'admin' || user?.role === 'teacher';

              return (
                <div key={msg.id}>
                  {showDay && (
                    <div className="my-4 flex items-center gap-3">
                      <div className="h-px flex-1 bg-[var(--rule)]" />
                      <span className="num text-[0.72rem] text-[var(--mute)]">{day}</span>
                      <div className="h-px flex-1 bg-[var(--rule)]" />
                    </div>
                  )}

                  <div
                    className={`group flex items-start gap-3 rounded-[9px] px-2.5 py-1.5 transition-colors hover:bg-white ${
                      sameAuthor ? 'mt-0' : 'mt-2.5'
                    }`}
                  >
                    {sameAuthor ? (
                      <div className="w-8 shrink-0 pt-0.5 text-right opacity-0 transition-opacity group-hover:opacity-100">
                        <span className="num text-[0.66rem] text-[var(--mute)]">
                          {formatTime(msg.created_at)}
                        </span>
                      </div>
                    ) : (
                      <div
                        aria-hidden="true"
                        className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-[0.72rem] font-semibold ${
                          isStaff
                            ? 'bg-[var(--navy)] text-white'
                            : isOwn
                            ? 'bg-[var(--deck-soft)] text-[#155937]'
                            : 'bg-[var(--ground)] text-[var(--navy)]'
                        }`}
                      >
                        {initials(msg.author_name)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      {!sameAuthor && (
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="text-[0.88rem] font-semibold text-[var(--ink)]">
                            {msg.author_name}
                          </span>
                          {isStaff && (
                            <span className="rounded bg-[var(--deck-soft)] px-1.5 py-0.5 text-[0.7rem] font-semibold capitalize text-[#155937]">
                              {msg.author_role}
                            </span>
                          )}
                          <span className="num text-[0.72rem] text-[var(--mute)]">
                            {formatTime(msg.created_at)}
                          </span>
                        </div>
                      )}
                      <p className="max-w-[65ch] whitespace-pre-wrap break-words text-[0.9rem] leading-[1.55] text-[var(--ink)]">
                        {msg.body}
                      </p>
                    </div>

                    {canDelete && (
                      <Tooltip content="Delete message">
                        <button
                          type="button"
                          onClick={() => deleteRoomMessage(msg.id)}
                          aria-label="Delete message"
                          className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[var(--mute)] opacity-0 transition-opacity hover:bg-[var(--miss-soft)] hover:text-[var(--miss)] focus:opacity-100 group-hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </Tooltip>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="border-t border-[var(--rule)] bg-white px-4 py-3 sm:px-6"
      >
        {error && (
          <div
            role="alert"
            className="mb-2.5 flex items-center gap-2 rounded-[8px] bg-[var(--miss-soft)] px-3 py-2 text-[0.82rem] text-[#8E2514]"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--miss)]" />
            <span>{error}</span>
          </div>
        )}
        <div className="flex items-end gap-2.5">
          <textarea
            id="room-chat-input"
            name="message"
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Message ${room.code}…`}
            title="Enter to send, Shift+Enter for new line"
            aria-label={`Message ${room.code}`}
            className="ap-input max-h-[120px] min-h-[42px] flex-1 resize-y py-2.5 text-[0.9rem] leading-normal"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="ap-btn h-[42px] shrink-0 px-4"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">{sending ? 'Sending…' : 'Send'}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
