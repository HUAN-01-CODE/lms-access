import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Megaphone, Pencil, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppShell } from '../../components/common/AppShell';
import { Modal } from '../../components/common/Modal';
import { Tooltip } from '../../components/common/Tooltip';
import { AnnouncementsTab } from '../../components/announcements/AnnouncementsTab';

export function AdminDashboard() {
  const {
    user,
    users,
    rooms,
    memberships,
    announcements,
    createRoom,
    updateRoom,
    deleteRoom,
    toggleRoomMember,
    updateUserRole,
  } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawView = searchParams.get('view');
  const view = rawView === 'users' ? 'users' : rawView === 'announcements' ? 'announcements' : 'rooms';

  const [createOpen, setCreateOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState(null);
  const [createAnnOpen, setCreateAnnOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [enrollRoom, setEnrollRoom] = useState(null);
  const [pendingMember, setPendingMember] = useState(null);
  const [confirmingMember, setConfirmingMember] = useState(false);
  const [actionNotice, setActionNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [updatingRoleId, setUpdatingRoleId] = useState('');

  async function handleRoleChange(targetUser, nextRole) {
    if (!targetUser || targetUser.role === nextRole) return;
    setActionError('');
    setActionNotice('');
    setUpdatingRoleId(targetUser.id);
    try {
      const res = await updateUserRole(targetUser.id, nextRole);
      if (res?.error) {
        setActionError(res.error);
      } else {
        setActionNotice(`Updated ${targetUser.full_name}'s role to ${nextRole}.`);
      }
    } finally {
      setUpdatingRoleId('');
    }
  }

  const { roomStats, userRoomCounts, enrolledIdsForRoom } = useMemo(() => {
    const rMap = new Map();
    const uMap = new Map();
    const activeEnrolled = new Set();
    for (const m of memberships) {
      const counts = rMap.get(m.room_id) || { teacher: 0, student: 0 };
      if (m.role_in_room === 'teacher') counts.teacher++;
      else counts.student++;
      rMap.set(m.room_id, counts);
      uMap.set(m.user_id, (uMap.get(m.user_id) || 0) + 1);
      if (enrollRoom && m.room_id === enrollRoom.id) {
        activeEnrolled.add(m.user_id);
      }
    }
    return { roomStats: rMap, userRoomCounts: uMap, enrolledIdsForRoom: activeEnrolled };
  }, [memberships, enrollRoom]);

  async function handleConfirmMemberToggle() {
    if (!pendingMember) return;
    const { room, targetUser, roleInRoom, isAdding } = pendingMember;
    setActionError('');
    setConfirmingMember(true);
    try {
      const res = await toggleRoomMember(room.id, targetUser.id, roleInRoom);
      if (res?.error) {
        setActionError(res.error);
      } else {
        setActionNotice(
          isAdding
            ? `Added ${targetUser.full_name} (${roleInRoom}) to ${room.code}.`
            : `Removed ${targetUser.full_name} from ${room.code}.`
        );
      }
      setPendingMember(null);
    } finally {
      setConfirmingMember(false);
    }
  }

  function openCreateRoomModal() {
    setEditingRoom(null);
    setCode('');
    setName('');
    setDescription('');
    setCreateOpen(true);
  }

  function openEditRoomModal(room) {
    setEditingRoom(room);
    setCode(room.code || '');
    setName(room.name || '');
    setDescription(room.description || '');
    setCreateOpen(true);
  }

  async function handleSaveRoom(e) {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    setActionError('');
    const res = editingRoom
      ? await updateRoom(editingRoom.id, { code, name, description })
      : await createRoom({ code, name, description });
    if (res?.error) {
      setActionError(res.error);
      return;
    }
    setActionNotice(
      editingRoom ? `Updated room ${code.trim().toUpperCase()}.` : `Created room ${code.trim().toUpperCase()}.`
    );
    setEditingRoom(null);
    setCode('');
    setName('');
    setDescription('');
    setCreateOpen(false);
  }

  const header = (
    <>
      <div>
        <h1 className="text-[1.06rem] font-semibold text-[var(--ink)]">
          Admin Control · Rooms &amp; Enrollments
        </h1>
        <p className="text-[0.84rem] text-[var(--mute)]">
          {user?.full_name} · Manage course rooms, instructors, and student enrollments
        </p>
      </div>
      <div className="flex-1" />
      <div className="ap-tabs" role="tablist" aria-label="Admin view">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'rooms'}
          onClick={() => setSearchParams({})}
          className="ap-tab"
        >
          Rooms <span className="num ml-1">{rooms.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'users'}
          onClick={() => setSearchParams({ view: 'users' })}
          className="ap-tab"
        >
          Users <span className="num ml-1">{users.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'announcements'}
          onClick={() => setSearchParams({ view: 'announcements' })}
          className="ap-tab"
        >
          Announcements <span className="num ml-1">{announcements.length}</span>
        </button>
      </div>
      {view === 'announcements' ? (
        <button type="button" onClick={() => setCreateAnnOpen(true)} className="ap-btn">
          <Megaphone className="h-4 w-4" />
          Post announcement
        </button>
      ) : (
        <button type="button" onClick={openCreateRoomModal} className="ap-btn">
          <Plus className="h-4 w-4" />
          Create room
        </button>
      )}
    </>
  );

  return (
    <AppShell header={header}>
      <main className="ap-page space-y-5">
        {actionNotice && (
          <div role="status" className="rounded-[9px] bg-[var(--deck-soft)] px-4 py-2.5 text-[0.85rem] text-[#155937]">
            {actionNotice}
          </div>
        )}
        {actionError && (
          <div role="alert" className="rounded-[9px] bg-[var(--miss-soft)] px-4 py-2.5 text-[0.85rem] text-[#8E2514]">
            {actionError}
          </div>
        )}
        {view === 'rooms' ? (
          <section className="ap-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--rule)] px-4 py-4 sm:px-6">
              <h2 className="text-[0.98rem] font-semibold text-[var(--ink)]">Course Rooms</h2>
              <span className="num text-[var(--mute)]">{rooms.length} active</span>
            </div>

            <div className="divide-y divide-[var(--rule)]">
              {rooms.map((room) => {
                const counts = roomStats.get(room.id) || { teacher: 0, student: 0 };
                const teacherCount = counts.teacher;
                const studentCount = counts.student;
                return (
                  <div
                    key={room.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="num rounded bg-[var(--navy)] px-2 py-0.5 text-[0.74rem] text-white">
                          {room.code}
                        </span>
                        <h3 className="text-[1rem] font-semibold text-[var(--ink)]">{room.name}</h3>
                      </div>
                      <p className="mt-1 text-[0.85rem] text-[var(--mute)]">{room.description}</p>
                      <div className="mt-1.5 flex items-center gap-4 text-[0.78rem] text-[var(--mute)]">
                        <span>
                          <span className="num text-[var(--ink)]">{teacherCount}</span> teacher
                          {teacherCount === 1 ? '' : 's'}
                        </span>
                        <span>
                          <span className="num text-[var(--ink)]">{studentCount}</span> student
                          {studentCount === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEnrollRoom(room)}
                        className="ap-btn-ghost"
                      >
                        <UserPlus className="h-4 w-4 text-[var(--navy)]" />
                        Manage enrollments
                      </button>
                      <Tooltip content={`Edit ${room.code}`}>
                        <button
                          type="button"
                          onClick={() => openEditRoomModal(room)}
                          aria-label={`Edit ${room.code}`}
                          className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--rule)] text-[var(--mute)] transition-colors hover:border-[var(--navy)] hover:text-[var(--navy)]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      </Tooltip>
                      <Tooltip content={`Delete ${room.code}`}>
                        <button
                          type="button"
                          onClick={() => deleteRoom(room.id)}
                          aria-label={`Delete ${room.code}`}
                          className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--rule)] text-[var(--mute)] transition-colors hover:border-[#E7B5AC] hover:bg-[var(--miss-soft)] hover:text-[var(--miss)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                );
              })}
              </div>
            </section>
          ) : view === 'announcements' ? (
            <AnnouncementsTab
              createOpenExternal={createAnnOpen}
              onCloseCreateExternal={() => setCreateAnnOpen(false)}
            />
          ) : (
            <section className="ap-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--rule)] px-4 py-4 sm:px-6">
                <h2 className="text-[0.98rem] font-semibold text-[var(--ink)]">
                  Registered Accounts
                </h2>
                <span className="num text-[var(--mute)]">{users.length} profiles</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[0.88rem]">
                  <thead>
                    <tr className="border-b border-[var(--rule)] bg-[#F7F9FC] text-[0.78rem] text-[var(--mute)]">
                      <th className="px-4 py-3 font-medium sm:px-6">Name</th>
                      <th className="px-4 py-3 font-medium sm:px-6">Email</th>
                      <th className="px-4 py-3 font-medium sm:px-6">Role</th>
                      <th className="px-4 py-3 font-medium sm:px-6">Rooms</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--rule)]">
                    {users.map((u) => {
                      const count = userRoomCounts.get(u.id) || 0;
                      return (
                        <tr key={u.id}>
                          <td className="px-4 py-3.5 font-medium text-[var(--ink)] sm:px-6">{u.full_name}</td>
                          <td className="px-4 py-3.5 text-[var(--mute)] sm:px-6">{u.email}</td>
                          <td className="px-4 py-3.5 sm:px-6">
                            {u.id === user?.id ? (
                              <span className="inline-block rounded bg-[var(--hl-soft)] px-2 py-0.5 text-[0.76rem] font-semibold capitalize text-[var(--ink)]">
                                {u.role} (you)
                              </span>
                            ) : (
                              <select
                                aria-label={`Role for ${u.full_name}`}
                                value={u.role}
                                disabled={updatingRoleId === u.id}
                                onChange={(e) => handleRoleChange(u, e.target.value)}
                                className="rounded-md border border-[var(--rule)] bg-white px-2.5 py-1 text-[0.8rem] font-medium capitalize text-[var(--ink)] focus:border-[var(--navy)] focus:outline-none disabled:opacity-60"
                              >
                                <option value="student">Student</option>
                                <option value="teacher">Teacher</option>
                                <option value="admin">Admin</option>
                              </select>
                            )}
                          </td>
                          <td className="num px-4 py-3.5 text-[var(--mute)] sm:px-6">{count}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
        )}
      </main>

      {/* Create / Edit Room Modal */}
      <Modal
        open={createOpen}
        onClose={() => {
          setEditingRoom(null);
          setCreateOpen(false);
        }}
        title={editingRoom ? `Edit ${editingRoom.code}` : 'Create course room'}
        subtitle={
          editingRoom
            ? 'Update the course code, title, or description.'
            : 'Create a course room before enrolling teachers and students.'
        }
      >
        <form onSubmit={handleSaveRoom} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[130px_1fr]">
            <div>
              <label htmlFor="room-code" className="mb-1 block text-[0.85rem] font-medium">
                Room code
              </label>
              <input
                id="room-code"
                type="text"
                required
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="CS 305"
                className="ap-input uppercase"
              />
            </div>
            <div>
              <label htmlFor="room-name" className="mb-1 block text-[0.85rem] font-medium">
                Course title
              </label>
              <input
                id="room-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Algorithms & Complexity"
                className="ap-input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="room-desc" className="mb-1 block text-[0.85rem] font-medium">
              Description
            </label>
            <textarea
              id="room-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Graph algorithms, dynamic programming, and NP-completeness."
              className="ap-input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setEditingRoom(null);
                setCreateOpen(false);
              }}
              className="ap-btn-ghost"
            >
              Cancel
            </button>
            <button type="submit" className="ap-btn">
              {editingRoom ? 'Save changes' : 'Create room'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Enrollment Modal */}
      <Modal
        open={Boolean(enrollRoom)}
        onClose={() => setEnrollRoom(null)}
        title={enrollRoom ? `Enrollments · ${enrollRoom.code}` : 'Enrollments'}
        subtitle="Add or remove teachers and students for this room."
      >
        {enrollRoom && (
          <div className="space-y-2.5">
            {users
              .filter((u) => u.role !== 'admin')
              .map((u) => {
                const enrolled = enrolledIdsForRoom.has(u.id);
                const roleInRoom = u.role === 'teacher' ? 'teacher' : 'student';
                return (
                  <label
                    key={u.id}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-[9px] border border-[var(--rule)] px-3.5 py-2.5 transition-colors hover:bg-[#F7F9FC]"
                  >
                    <div className="flex items-center gap-3">
                      <Users className="h-4 w-4 text-[var(--mute)]" />
                      <div>
                        <div className="text-[0.9rem] font-medium text-[var(--ink)]">
                          {u.full_name}
                        </div>
                        <div className="text-[0.78rem] text-[var(--mute)]">
                          {u.email} · <span className="capitalize">{u.role}</span>
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={enrolled}
                      onChange={() =>
                        setPendingMember({
                          room: enrollRoom,
                          targetUser: u,
                          roleInRoom,
                          isAdding: !enrolled,
                        })
                      }
                      className="h-4 w-4 accent-[var(--navy)]"
                    />
                  </label>
                );
              })}
          </div>
        )}
      </Modal>

      {/* Confirm Enrollment Change Modal */}
      <Modal
        open={Boolean(pendingMember)}
        onClose={() => setPendingMember(null)}
        closedBy="closerequest"
        title={
          pendingMember
            ? pendingMember.isAdding
              ? `Add ${pendingMember.roleInRoom} to ${pendingMember.room.code}?`
              : `Remove ${pendingMember.roleInRoom} from ${pendingMember.room.code}?`
            : 'Confirm enrollment'
        }
        subtitle={
          pendingMember
            ? `${pendingMember.room.code} — ${pendingMember.room.name}`
            : undefined
        }
      >
        {pendingMember && (
          <>
            <p className="text-[0.9rem] text-[var(--mute)]">
              {pendingMember.isAdding ? (
                <>
                  Grant <strong className="text-[var(--ink)]">{pendingMember.targetUser.full_name}</strong>{' '}
                  ({pendingMember.targetUser.email}) <strong className="text-[var(--ink)]">{pendingMember.roleInRoom}</strong>{' '}
                  access to <strong className="text-[var(--ink)]">{pendingMember.room.code}</strong>?
                </>
              ) : (
                <>
                  Remove <strong className="text-[var(--ink)]">{pendingMember.targetUser.full_name}</strong>{' '}
                  ({pendingMember.targetUser.email}) from{' '}
                  <strong className="text-[var(--ink)]">{pendingMember.room.code}</strong>?
                </>
              )}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                disabled={confirmingMember}
                onClick={() => setPendingMember(null)}
                className="ap-btn-ghost"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmingMember}
                onClick={handleConfirmMemberToggle}
                className={
                  pendingMember.isAdding
                    ? 'ap-btn'
                    : 'inline-flex items-center gap-2 rounded-[9px] bg-[var(--miss)] px-4 py-2 text-[0.88rem] font-semibold text-white transition-colors hover:bg-[#B83823]'
                }
              >
                {confirmingMember
                  ? 'Saving…'
                  : pendingMember.isAdding
                  ? `Confirm & add ${pendingMember.roleInRoom}`
                  : 'Remove'}
              </button>
            </div>
          </>
        )}
      </Modal>
    </AppShell>
  );
}
