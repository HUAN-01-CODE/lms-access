import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BookOpenText,
  Check,
  ClipboardCheck,
  DoorOpen,
  Gamepad2,
  Layers,
  LogOut,
  Megaphone,
  MessageSquare,
  Palette,
  RefreshCw,
  Scale,
  Search,
  Shield,
  Upload,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { computeStudentAssignmentStats } from '../../engine/assignmentUtils';
import { PALETTE_PRESETS } from '../../engine/paletteUtils';
import { Modal } from './Modal';
import { Tooltip } from './Tooltip';
import { LegalModal } from '../legal/LegalModal';
import { BrandLogo } from './BrandLogo';

export function AppShell({ header, children, onSearchOpen, focusMode = false }) {
  const {
    user,
    signOut,
    updateMyProfile,
    isSupabaseConfigured,
    refreshing,
    refreshWorkspace,
    syncError,
    rooms,
    memberships,
    modules,
    assignments,
    submissions,
    announcements,
    seenAnnouncements,
    palettePrefs,
    updatePalettePrefs,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profilePassword, setProfilePassword] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileStatus, setProfileStatus] = useState({ error: '', ok: '' });
  const firstModId = modules[0]?.id || '';
  const userInitials = (user?.full_name || 'A')
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  function openProfileModal() {
    setProfileName(user?.full_name || '');
    setProfilePassword('');
    setProfileStatus({ error: '', ok: '' });
    setProfileOpen(true);
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    setProfileStatus({ error: '', ok: '' });
    setProfileSaving(true);
    try {
      const res = await updateMyProfile({
        fullName: profileName,
        newPassword: profilePassword || undefined,
      });
      if (res?.error) {
        setProfileStatus({ error: res.error, ok: '' });
        return;
      }
      setProfilePassword('');
      setProfileStatus({ error: '', ok: 'Account details updated.' });
    } finally {
      setProfileSaving(false);
    }
  }

  const urgentAssignmentCount = useMemo(() => {
    if (user?.role !== 'student') return 0;
    const enrolledIds = new Set(
      memberships.filter((m) => m.user_id === user.id).map((m) => m.room_id)
    );
    const activeRoomIds =
      enrolledIds.size > 0 ? enrolledIds : new Set(rooms.map((r) => r.id));
    const myAssignments = assignments.filter((a) => activeRoomIds.has(a.room_id));
    const subMap = new Map(
      submissions.filter((s) => s.student_id === user.id).map((s) => [s.assignment_id, s])
    );
    return computeStudentAssignmentStats(myAssignments, subMap).urgentCount;
  }, [user, rooms, memberships, assignments, submissions]);

  const unreadAnnouncementCount = useMemo(() => {
    if (user?.role !== 'student') return 0;
    const enrolledIds = new Set(
      memberships.filter((m) => m.user_id === user.id).map((m) => m.room_id)
    );
    const activeRoomIds =
      enrolledIds.size > 0 ? enrolledIds : new Set(rooms.map((r) => r.id));
    const seenSet = new Set(seenAnnouncements?.[user.id] || []);
    let unread = 0;
    for (const a of announcements) {
      if ((a.room_id === null || activeRoomIds.has(a.room_id)) && !seenSet.has(a.id)) {
        unread += 1;
      }
    }
    return unread;
  }, [user, rooms, memberships, announcements, seenAnnouncements]);

  const navItems =
    user?.role === 'admin'
      ? [
          { key: 'admin', label: 'Rooms & enrollments', icon: Shield, to: '/admin' },
          { key: 'users', label: 'Directory', icon: Users, to: '/admin?view=users' },
          { key: 'admin-announcements', label: 'Announcements', icon: Megaphone, to: '/admin?view=announcements' },
        ]
      : user?.role === 'teacher'
      ? [
          { key: 'teacher', label: 'Assigned rooms', icon: DoorOpen, to: '/teacher' },
          { key: 'teacher-assignments', label: 'Assignments & grades', icon: ClipboardCheck, to: '/teacher?tab=assignments' },
          { key: 'teacher-announcements', label: 'Announcements', icon: Megaphone, to: '/teacher?tab=announcements' },
          { key: 'teacher-chat', label: 'Class chat', icon: MessageSquare, to: '/teacher?tab=chat' },
          { key: 'upload', label: 'Upload module', icon: Upload, to: '/teacher?upload=1' },
        ]
      : [
          { key: 'rooms', label: 'Rooms', icon: DoorOpen, to: '/student' },
          {
            key: 'assignments',
            label: urgentAssignmentCount
              ? `Assignments (${urgentAssignmentCount} due soon)`
              : 'Assignments & grades',
            icon: ClipboardCheck,
            to: '/student?tab=assignments',
            badge: urgentAssignmentCount,
          },
          {
            key: 'student-announcements',
            label: unreadAnnouncementCount
              ? `Announcements (${unreadAnnouncementCount} unread)`
              : 'Announcements',
            icon: Megaphone,
            to: '/student?tab=announcements',
            badge: unreadAnnouncementCount,
          },
          {
            key: 'workspace',
            label: firstModId ? 'Module workspace' : 'No modules yet',
            icon: BookOpenText,
            to: firstModId ? `/student/modules/${firstModId}` : '/student',
            disabled: !firstModId,
          },
          {
            key: 'decks',
            label: firstModId ? 'Decks' : 'No decks yet',
            icon: Layers,
            to: firstModId ? `/student/modules/${firstModId}?tab=cards` : '/student',
            disabled: !firstModId,
          },
          {
            key: 'games',
            label: firstModId ? 'Study games' : 'No modules yet',
            icon: Gamepad2,
            to: firstModId ? `/student/modules/${firstModId}?tab=practice` : '/student',
            disabled: !firstModId,
          },
        ];

  function isActive(item) {
    const path = location.pathname;
    const search = location.search;
    if (item.key === 'assignments') {
      return (
        path.startsWith('/student/assignments/') ||
        ((path === '/student' || path.startsWith('/student/rooms/')) && search.includes('tab=assignments'))
      );
    }
    if (item.key === 'student-announcements') {
      return (path === '/student' || path.startsWith('/student/rooms/')) && search.includes('tab=announcements');
    }
    if (item.key === 'rooms') {
      return (
        (path === '/student' || path.startsWith('/student/rooms/')) &&
        !search.includes('tab=assignments') &&
        !search.includes('tab=announcements')
      );
    }
    if (item.key === 'workspace') {
      return path.startsWith('/student/modules/') && !search.includes('tab=cards') && !search.includes('tab=practice');
    }
    if (item.key === 'decks') return path.startsWith('/student/modules/') && search.includes('tab=cards');
    if (item.key === 'games') return path.startsWith('/student/modules/') && search.includes('tab=practice');
    if (item.key === 'users') return path === '/admin' && search.includes('view=users');
    if (item.key === 'admin-announcements') return path === '/admin' && search.includes('view=announcements');
    if (item.key === 'admin') return path === '/admin' && !search.includes('view=users') && !search.includes('view=announcements');
    if (item.key === 'teacher-assignments') return path === '/teacher' && search.includes('tab=assignments');
    if (item.key === 'teacher-announcements') return path === '/teacher' && search.includes('tab=announcements');
    if (item.key === 'teacher-chat') return path === '/teacher' && search.includes('tab=chat');
    if (item.key === 'upload') return path === '/teacher' && search.includes('upload=1');
    if (item.key === 'teacher') return path === '/teacher' && !search.includes('upload=1') && !search.includes('tab=assignments') && !search.includes('tab=announcements') && !search.includes('tab=chat');
    return path === item.to;
  }

  if (focusMode) {
    return <div className="min-h-screen bg-[var(--ground)]">{children}</div>;
  }

  async function confirmSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      setSignOutOpen(false);
      navigate('/login', { replace: true });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="grid min-h-screen grid-cols-1 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[64px_minmax(0,1fr)] md:grid-rows-1">
      {/* Desktop 64px signature navy rail — column fills full page height while inner icons stay sticky */}
      <nav
        aria-label="Main navigation"
        className="no-print hidden bg-[var(--navy)] md:block"
      >
        <div className="sticky top-0 flex h-screen flex-col items-center gap-1.5 py-3.5">
        <button
          type="button"
          onClick={() => navigate(`/${user?.role || 'student'}`)}
          aria-label="Access+ Home"
          className="mb-3.5 grid place-items-center"
        >
          <BrandLogo compact onDark />
        </button>

        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item);
          return (
            <Tooltip key={item.key} content={item.label} side="right">
              <button
                type="button"
                disabled={item.disabled}
                onClick={() => navigate(item.to)}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                className={`relative grid h-[42px] w-[42px] place-items-center rounded-[10px] transition-colors ${
                  active
                    ? 'bg-[var(--hl)] text-[var(--navy)]'
                    : 'text-[var(--navy-ink)] hover:bg-[var(--navy-2)] hover:text-white'
                }`}
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                {item.badge > 0 && (
                  <span className="num absolute -right-0.5 -top-0.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-[var(--miss)] px-1 text-[0.62rem] font-semibold text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            </Tooltip>
          );
        })}

        {onSearchOpen && (
          <Tooltip content="Search module pages" shortcut="Ctrl+K" side="right">
            <button
              type="button"
              onClick={onSearchOpen}
              aria-label="Search module pages"
              className="grid h-[42px] w-[42px] place-items-center rounded-[10px] text-[var(--navy-ink)] transition-colors hover:bg-[var(--navy-2)] hover:text-white"
            >
              <Search className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </button>
          </Tooltip>
        )}

        <div className="flex-1" />

        {isSupabaseConfigured && (
          <Tooltip content="Sync workspace now" side="right">
            <button
              type="button"
              disabled={refreshing}
              onClick={refreshWorkspace}
              aria-label="Sync workspace now"
              className="grid h-[42px] w-[42px] place-items-center rounded-[10px] text-[var(--navy-ink)] transition-colors hover:bg-[var(--navy-2)] hover:text-white disabled:opacity-60"
            >
              <RefreshCw
                className={`h-[17px] w-[17px] ${refreshing ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
            </button>
          </Tooltip>
        )}

        <Tooltip content="Workspace color palette" side="right">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Workspace color palette"
            className="grid h-[42px] w-[42px] place-items-center rounded-[10px] text-[var(--navy-ink)] transition-colors hover:bg-[var(--navy-2)] hover:text-white"
          >
            <Palette className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </Tooltip>

        <Tooltip content="Terms & Privacy Policy" side="right">
          <button
            type="button"
            onClick={() => setLegalOpen(true)}
            aria-label="Terms & Privacy Policy"
            className="grid h-[42px] w-[42px] place-items-center rounded-[10px] text-[var(--navy-ink)] transition-colors hover:bg-[var(--navy-2)] hover:text-white"
          >
            <Scale className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </Tooltip>

        <Tooltip content={`Account settings · ${user?.full_name}`} side="right">
          <button
            type="button"
            onClick={openProfileModal}
            aria-label={`Account settings for ${user?.full_name}`}
            className="mb-1 grid h-8 w-8 place-items-center rounded-full bg-[var(--navy-2)] text-[0.74rem] font-semibold text-white transition-colors hover:bg-[var(--hl)] hover:text-[var(--navy)]"
          >
            {userInitials}
          </button>
        </Tooltip>

        <Tooltip content={`Sign out (${user?.full_name})`} side="right">
          <button
            type="button"
            onClick={() => setSignOutOpen(true)}
            aria-label="Sign out"
            className="grid h-[42px] w-[42px] place-items-center rounded-[10px] text-[var(--navy-ink)] transition-colors hover:bg-[var(--navy-2)] hover:text-white"
          >
            <LogOut className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </Tooltip>
        </div>
      </nav>

      {/* Mobile compact navy top bar — nav scrolls in middle, utility controls pinned on right */}
      <nav
        aria-label="Mobile navigation"
        className="no-print flex items-center gap-2 bg-[var(--navy)] px-3 py-2 text-white md:hidden"
      >
        <button
          type="button"
          onClick={() => navigate(`/${user?.role || 'student'}`)}
          aria-label="Access+ Home"
          className="shrink-0"
        >
          <BrandLogo onDark size="sm" />
        </button>
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            return (
              <button
                key={item.key}
                type="button"
                disabled={item.disabled}
                onClick={() => navigate(item.to)}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                  active ? 'bg-[var(--hl)] text-[var(--navy)]' : 'text-[var(--navy-ink)]'
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.75} />
                {item.badge > 0 && (
                  <span className="num absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--miss)] px-1 text-[0.6rem] font-semibold text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
          {onSearchOpen && (
            <button
              type="button"
              onClick={onSearchOpen}
              aria-label="Search module pages"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--navy-ink)]"
            >
              <Search className="h-4 w-4" strokeWidth={1.75} />
            </button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1 border-l border-white/15 pl-1.5">
          {isSupabaseConfigured && (
            <button
              type="button"
              disabled={refreshing}
              onClick={refreshWorkspace}
              aria-label="Sync workspace"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--navy-ink)]"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            </button>
          )}
          <button
            type="button"
            onClick={openProfileModal}
            aria-label="Account settings"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--navy-2)] text-[0.68rem] font-semibold text-white"
          >
            {userInitials}
          </button>
          <button
            type="button"
            onClick={() => setSignOutOpen(true)}
            aria-label="Sign out"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--navy-ink)]"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </nav>

      {/* Main surface column */}
      <div className="flex min-w-0 flex-col">
        {header && (
          <header className="no-print sticky top-0 z-20 flex min-h-[60px] flex-wrap items-center gap-2.5 border-b border-[var(--rule)] bg-[var(--ground)] px-4 py-3 md:gap-3.5 md:px-8">
            {header}
          </header>
        )}
        {syncError && (
          <div
            role="alert"
            className="no-print flex items-center gap-2 border-b border-[#E7B5AC] bg-[var(--miss-soft)] px-4 py-2 text-[0.82rem] text-[#8E2514] md:px-8"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--miss)]" />
            <span>Sync error: {syncError}</span>
          </div>
        )}
        {children}
      </div>

      <Modal
        open={signOutOpen}
        onClose={() => setSignOutOpen(false)}
        closedBy="closerequest"
        title="Sign out of Access+?"
        subtitle={user ? `Signed in as ${user.full_name} (${user.email})` : undefined}
      >
        <p className="text-[0.9rem] text-[var(--mute)]">
          You will be returned to the sign-in screen. Any unsaved edits in open forms will be lost.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            disabled={signingOut}
            onClick={() => setSignOutOpen(false)}
            className="ap-btn-ghost"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={confirmSignOut}
            className="inline-flex items-center gap-2 rounded-[9px] bg-[var(--miss)] px-4 py-2 text-[0.88rem] font-semibold text-white transition-colors hover:bg-[#B83823]"
          >
            <LogOut className="h-4 w-4" />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </Modal>

      <Modal
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        title="Workspace color palette"
        subtitle="Customize the navigation rail, buttons, and desk ground while keeping white sheets legible."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {Object.values(PALETTE_PRESETS).map((preset) => {
              const selected = palettePrefs?.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updatePalettePrefs({ ...palettePrefs, presetId: preset.id })}
                  className={`flex items-center justify-between gap-3 rounded-[10px] border p-3 text-left transition-colors ${
                    selected
                      ? 'border-[var(--navy)] bg-[#F4F6FA]'
                      : 'border-[var(--rule)] bg-white hover:border-[#B5C0D2]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[0.9rem] font-semibold text-[var(--ink)]">
                      {preset.label}
                      {selected && <Check className="h-3.5 w-3.5 text-[var(--navy)]" />}
                    </div>
                    <p className="mt-0.5 text-[0.76rem] text-[var(--mute)]">{preset.desc}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1" aria-hidden="true">
                    <span className="h-5 w-5 rounded-md" style={{ backgroundColor: preset.navy }} />
                    <span
                      className="h-5 w-5 rounded-md border border-[var(--rule)]"
                      style={{ backgroundColor: preset.ground }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--rule)] bg-[#FAFBFD] px-3.5 py-3">
            <div>
              <label htmlFor="custom-palette-color" className="block text-[0.86rem] font-semibold text-[var(--ink)]">
                Custom primary color
              </label>
              <p className="text-[0.76rem] text-[var(--mute)]">
                Automatically darkens light picks to maintain 4.5:1 button contrast.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="custom-palette-color"
                type="color"
                aria-label="Pick custom ink color"
                value={palettePrefs?.customHex || '#1B2A4A'}
                onChange={(e) =>
                  updatePalettePrefs({ presetId: 'custom', customHex: e.target.value.toUpperCase() })
                }
                className="h-9 w-12 cursor-pointer rounded border border-[var(--rule)] bg-white p-0.5"
              />
              <span className="num text-[var(--mute)]">{palettePrefs?.customHex || '#1B2A4A'}</span>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--rule)] pt-3">
            <button
              type="button"
              onClick={() => updatePalettePrefs({ presetId: 'ink', customHex: '#1B2A4A' })}
              className="ap-btn-ghost py-1.5 text-[0.82rem]"
            >
              Reset to Ink Navy
            </button>
            <button type="button" onClick={() => setPaletteOpen(false)} className="ap-btn py-1.5 text-[0.84rem]">
              Done
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title="Account settings"
        subtitle={user ? `${user.email} · ${user.role}` : undefined}
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          {profileStatus.error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[9px] bg-[var(--miss-soft)] px-3.5 py-2.5 text-[0.84rem] text-[#8E2514]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--miss)]" />
              <span>{profileStatus.error}</span>
            </div>
          )}
          {profileStatus.ok && (
            <div
              role="status"
              className="rounded-[9px] bg-[var(--deck-soft)] px-3.5 py-2.5 text-[0.84rem] text-[#155937]"
            >
              {profileStatus.ok}
            </div>
          )}
          <div>
            <label htmlFor="profile-fullname" className="mb-1 block text-[0.85rem] font-medium">
              Display name
            </label>
            <input
              id="profile-fullname"
              type="text"
              required
              minLength={2}
              autoComplete="name"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="ap-input"
            />
          </div>
          <div>
            <label htmlFor="profile-password" className="mb-1 block text-[0.85rem] font-medium">
              New password <span className="font-normal text-[var(--mute)]">(optional)</span>
            </label>
            <input
              id="profile-password"
              type="password"
              minLength={8}
              autoComplete="new-password"
              value={profilePassword}
              onChange={(e) => setProfilePassword(e.target.value)}
              placeholder="Leave blank to keep current password"
              className="ap-input"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-3">
            <div className="flex items-center gap-3 text-[0.8rem] text-[var(--mute)]">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  setPaletteOpen(true);
                }}
                className="inline-flex items-center gap-1 font-medium text-[var(--navy)] hover:underline"
              >
                <Palette className="h-3.5 w-3.5" />
                Palette
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  setLegalOpen(true);
                }}
                className="inline-flex items-center gap-1 font-medium text-[var(--navy)] hover:underline"
              >
                <Scale className="h-3.5 w-3.5" />
                Terms & Privacy
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setProfileOpen(false)} className="ap-btn-ghost">
                Close
              </button>
              <button type="submit" disabled={profileSaving} className="ap-btn">
                {profileSaving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <LegalModal open={legalOpen} onClose={() => setLegalOpen(false)} />
    </div>
  );
}
