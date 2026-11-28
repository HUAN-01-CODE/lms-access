import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Megaphone, Pin, PinOff, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { Tooltip } from '../common/Tooltip';

function formatTimestamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function PinnedAnnouncementBanner({ announcements, roomMap, onOpen }) {
  const latestPinned = useMemo(() => {
    let best = null;
    for (const a of announcements || []) {
      if (!a.pinned) continue;
      if (!best || new Date(a.created_at) > new Date(best.created_at)) {
        best = a;
      }
    }
    return best;
  }, [announcements]);

  if (!latestPinned) return null;
  const targetRoom = latestPinned.room_id ? roomMap?.get(latestPinned.room_id) : null;

  return (
    <section
      aria-label="Important announcement"
      className="ap-sheet flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-[3px] bg-[var(--hl)]" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[0.76rem] text-[var(--mute)]">
            <span className="num rounded bg-[var(--navy)] px-1.5 py-0.5 text-[0.68rem] font-semibold text-white">
              {targetRoom ? targetRoom.code : 'Campus-wide'}
            </span>
            <span className="font-medium text-[var(--ink)]">Pinned notice</span>
            <span>· {latestPinned.author_name}</span>
          </div>
          <p className="mt-0.5 truncate text-[0.92rem] font-semibold text-[var(--ink)]">
            {latestPinned.title}
          </p>
        </div>
      </div>
      <button type="button" onClick={() => onOpen?.(latestPinned)} className="ap-btn-ghost py-1.5 text-[0.82rem]">
        Read notice
      </button>
    </section>
  );
}

export function AnnouncementsTab({
  room = null,
  allowedRooms = [],
  createOpenExternal,
  onCloseCreateExternal,
}) {
  const {
    user,
    rooms,
    memberships,
    announcements,
    createAnnouncement,
    togglePinAnnouncement,
    deleteAnnouncement,
    markAnnouncementsRead,
  } = useApp();

  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'pinned'
  const [createOpenInternal, setCreateOpenInternal] = useState(false);
  const [composeRoomId, setComposeRoomId] = useState(room?.id || '');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canPost = user?.role === 'admin' || user?.role === 'teacher';
  const isComposeOpen = Boolean(createOpenExternal ?? createOpenInternal);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const composeRooms = useMemo(() => {
    if (allowedRooms.length > 0) return allowedRooms;
    if (user?.role === 'teacher') {
      const ids = new Set(
        memberships
          .filter((m) => m.user_id === user.id && m.role_in_room === 'teacher')
          .map((m) => m.room_id)
      );
      return ids.size > 0 ? rooms.filter((r) => ids.has(r.id)) : rooms;
    }
    return rooms;
  }, [allowedRooms, user, memberships, rooms]);

  useEffect(() => {
    if (room?.id) {
      setComposeRoomId(room.id);
    } else if (user?.role === 'teacher' && !composeRoomId && composeRooms[0]?.id) {
      setComposeRoomId(composeRooms[0].id);
    }
  }, [room?.id, user?.role, composeRoomId, composeRooms]);

  const visibleAnnouncements = useMemo(() => {
    let scoped;
    if (room) {
      scoped = announcements.filter((a) => a.room_id === room.id || a.room_id === null);
    } else if (user?.role === 'student') {
      const enrolledIds = new Set(
        memberships.filter((m) => m.user_id === user.id).map((m) => m.room_id)
      );
      const allowedSet = enrolledIds.size > 0 ? enrolledIds : new Set(rooms.map((r) => r.id));
      scoped = announcements.filter((a) => a.room_id === null || allowedSet.has(a.room_id));
    } else if (user?.role === 'teacher') {
      const allowedSet = new Set(composeRooms.map((r) => r.id));
      scoped = announcements.filter((a) => a.room_id === null || allowedSet.has(a.room_id));
    } else {
      scoped = announcements;
    }

    return [...scoped].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return new Date(b.created_at) - new Date(a.created_at);
    });
  }, [announcements, room, user, memberships, rooms, composeRooms]);

  useEffect(() => {
    if (visibleAnnouncements.length > 0) {
      markAnnouncementsRead(visibleAnnouncements.map((a) => a.id));
    }
  }, [visibleAnnouncements, markAnnouncementsRead]);

  const displayed = useMemo(
    () => (filterMode === 'pinned' ? visibleAnnouncements.filter((a) => a.pinned) : visibleAnnouncements),
    [visibleAnnouncements, filterMode]
  );

  function closeCompose() {
    setFormError('');
    setCreateOpenInternal(false);
    onCloseCreateExternal?.();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setFormError('');
    setSubmitting(true);
    try {
      const targetRoomId = user?.role === 'admin' ? composeRoomId || null : composeRoomId;
      const res = await createAnnouncement({
        roomId: targetRoomId,
        title,
        body,
        pinned,
      });
      if (res?.error) {
        setFormError(res.error);
        return;
      }
      setTitle('');
      setBody('');
      setPinned(false);
      closeCompose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="ap-tabs" role="tablist" aria-label="Announcement filter">
          <button
            type="button"
            role="tab"
            aria-selected={filterMode === 'all'}
            onClick={() => setFilterMode('all')}
            className="ap-tab py-1 text-[0.83rem]"
          >
            All <span className="num ml-1">{visibleAnnouncements.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterMode === 'pinned'}
            onClick={() => setFilterMode('pinned')}
            className="ap-tab py-1 text-[0.83rem]"
          >
            Pinned <span className="num ml-1">{visibleAnnouncements.filter((a) => a.pinned).length}</span>
          </button>
        </div>

        {canPost && createOpenExternal === undefined && (
          <button type="button" onClick={() => setCreateOpenInternal(true)} className="ap-btn">
            <Plus className="h-4 w-4" />
            Post announcement
          </button>
        )}
      </div>

      {displayed.length === 0 ? (
        <div className="ap-card p-8 text-center">
          <Megaphone className="mx-auto h-7 w-7 text-[var(--mute)]" strokeWidth={1.6} />
          <p className="mt-2.5 text-[0.92rem] font-medium text-[var(--ink)]">
            {filterMode === 'pinned' ? 'No pinned notices yet' : 'No announcements posted yet'}
          </p>
          <p className="mt-1 text-[0.84rem] text-[var(--mute)]">
            {canPost
              ? 'Post important schedule changes, exam reminders, or room updates.'
              : 'Important notices from your professors or administrator will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map((item) => {
            const targetRoom = item.room_id ? roomMap.get(item.room_id) : null;
            const canManage = user?.role === 'admin' || user?.id === item.author_id;
            return (
              <article
                key={item.id}
                className="ap-card px-4 py-4 sm:px-6 sm:py-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[0.76rem]">
                      {item.pinned && (
                        <span className="inline-flex items-center gap-1 rounded bg-[var(--hl-soft)] px-2 py-0.5 font-semibold text-[var(--ink)]">
                          <Pin className="h-3 w-3" />
                          Pinned
                        </span>
                      )}
                      <span
                        className={`num rounded px-2 py-0.5 text-[0.7rem] font-semibold ${
                          targetRoom
                            ? 'bg-[var(--ground)] text-[var(--navy)]'
                            : 'bg-[var(--navy)] text-white'
                        }`}
                      >
                        {targetRoom ? targetRoom.code : 'Campus-wide'}
                      </span>
                      <span className="font-medium text-[var(--ink)]">{item.author_name}</span>
                      <span className="rounded bg-[#F3F5F9] px-1.5 py-0.5 capitalize text-[var(--mute)]">
                        {item.author_role}
                      </span>
                      <span className="num text-[var(--mute)]">{formatTimestamp(item.created_at)}</span>
                    </div>
                    <h3 className="text-[1rem] font-semibold text-[var(--ink)]">{item.title}</h3>
                  </div>

                  {canManage && (
                    <div className="flex shrink-0 items-center gap-1">
                      <Tooltip content={item.pinned ? 'Unpin notice' : 'Pin notice'}>
                        <button
                          type="button"
                          onClick={() => togglePinAnnouncement(item.id)}
                          aria-label={item.pinned ? `Unpin ${item.title}` : `Pin ${item.title}`}
                          className="grid h-8 w-8 place-items-center rounded-lg text-[var(--mute)] transition-colors hover:bg-[var(--ground)] hover:text-[var(--ink)]"
                        >
                          {item.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                        </button>
                      </Tooltip>
                      <Tooltip content="Delete announcement">
                        <button
                          type="button"
                          onClick={() => deleteAnnouncement(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="grid h-8 w-8 place-items-center rounded-lg text-[var(--mute)] transition-colors hover:bg-[var(--miss-soft)] hover:text-[var(--miss)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </Tooltip>
                    </div>
                  )}
                </div>

                <p className="mt-2.5 max-w-[68ch] whitespace-pre-line text-[0.9rem] leading-relaxed text-[var(--ink)]">
                  {item.body}
                </p>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={isComposeOpen}
        onClose={closeCompose}
        title="Post announcement"
        subtitle="Broadcast important dates, room updates, or exam reminders."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[9px] bg-[var(--miss-soft)] px-3.5 py-2.5 text-[0.84rem] text-[#8E2514]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--miss)]" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label htmlFor="ann-scope" className="mb-1 block text-[0.85rem] font-medium">
              Audience
            </label>
            <select
              id="ann-scope"
              value={composeRoomId}
              onChange={(e) => setComposeRoomId(e.target.value)}
              className="ap-input"
            >
              {user?.role === 'admin' && <option value="">Campus-wide (all rooms)</option>}
              {composeRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} — {r.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ann-title" className="mb-1 block text-[0.85rem] font-medium">
              Headline
            </label>
            <input
              id="ann-title"
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Midterm review session moved to Friday"
              className="ap-input"
            />
          </div>

          <div>
            <label htmlFor="ann-body" className="mb-1 block text-[0.85rem] font-medium">
              Message
            </label>
            <textarea
              id="ann-body"
              rows={4}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Share schedule updates, submission reminders, or exam coverage."
              className="ap-input"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-[0.86rem] text-[var(--ink)]">
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="h-4 w-4 accent-[var(--navy)]"
            />
            <span>Pin as important notice</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={closeCompose} className="ap-btn-ghost">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="ap-btn">
              <Megaphone className="h-4 w-4" />
              {submitting ? 'Posting…' : 'Post announcement'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
