import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient';
import { PREVIEW_USERS } from '../services/previewUsers';
import {
  dbAddAssignmentComment,
  dbCreateAnnouncement,
  dbCreateAssignment,
  dbCreateDeck,
  dbCreateRoom,
  dbDeleteAnnouncement,
  dbDeleteAssignment,
  dbDeleteCard,
  dbDeleteModule,
  dbDeleteRoom,
  dbDeleteRoomMessage,
  dbDownloadModuleBlob,
  dbDownloadSubmissionBlob,
  dbGradeSubmission,
  dbInsertCards,
  dbMarkAnnouncementsRead,
  dbSaveReviewer,
  dbSendRoomMessage,
  dbSubmitAssignment,
  dbTogglePinAnnouncement,
  dbToggleRoomMember,
  dbUpdateAssignment,
  dbUpdateCard,
  dbUpdateProfileName,
  dbUpdateRoom,
  dbUpdateUserRole,
  dbUploadModule,
  dbUploadSubmissionFile,
  dbUpsertCardProgress,
  fetchWorkspaceSnapshot,
} from '../services/dataService';
import {
  ALLOWED_SUBMISSION_EXTS,
  SUBMISSION_MAX_BYTES,
  normalizeAttachmentUrl,
} from '../engine/assignmentUtils';
import { generateExtractiveReviewer } from '../engine/reviewerGenerator';
import { extractCardsFromModule } from '../engine/regexExtractor';
import { refreshCardDueLabel, scheduleFsrsCard } from '../engine/fsrsScheduler';
import { parseDocumentFile, parsePlainTextFallback } from '../engine/unifiedParser';
import {
  AUTH_LIMIT,
  POST_LIMIT,
  SIGNUP_LIMIT,
  checkRateLimit,
  clearRateLimit,
  hashPassword,
  recordRateLimitHit,
} from '../engine/rateLimiter';
import {
  applyPaletteToDocument,
  loadPalettePrefs,
  savePalettePrefs,
} from '../engine/paletteUtils';

const STORAGE_KEY = 'access_plus_state_v2';

function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function hydrateInsertedCards(rows, moduleId) {
  return rows.map((row) => ({
    ...row,
    module_id: moduleId,
    anchor: row.front,
    stability: 0,
    difficulty: 0,
    elapsed_days: 0,
    scheduled_days: 0,
    reps: 0,
    lapses: 0,
    state: 0,
    due_label: 'Due now',
  }));
}

function recordAuthFailure(normalizedEmail, fallbackMessage) {
  const hitEmail = recordRateLimitHit(`auth:${normalizedEmail}`, AUTH_LIMIT);
  const hitGlobal = recordRateLimitHit('auth:global', AUTH_LIMIT);
  const retryAfterSec = Math.max(hitEmail.retryAfterSec, hitGlobal.retryAfterSec);
  if (retryAfterSec > 0) {
    return {
      error: `Too many sign-in attempts. Try again in ${retryAfterSec}s.`,
      retryAfterSec,
    };
  }
  return { error: fallbackMessage };
}

async function fetchProfileById(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, role')
    .eq('id', userId)
    .single();
  return error ? null : data;
}

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const saved = useMemo(() => (isSupabaseConfigured ? null : loadSavedState()), []);

  const [user, setUser] = useState(saved?.user ?? null);
  const [users, setUsers] = useState(saved?.users ?? (isSupabaseConfigured ? [] : PREVIEW_USERS));
  const [rawRooms, setRawRooms] = useState(saved?.rooms ?? []);
  const [memberships, setMemberships] = useState(saved?.memberships ?? []);
  const [modules, setModules] = useState(saved?.modules ?? []);
  const [reviewerItems, setReviewerItems] = useState(saved?.reviewerItems ?? []);
  const [decks, setDecks] = useState(saved?.decks ?? []);
  const [cards, setCards] = useState(() =>
    (saved?.cards ?? []).map((c) => refreshCardDueLabel(c))
  );
  const [assignments, setAssignments] = useState(saved?.assignments ?? []);
  const [submissions, setSubmissions] = useState(saved?.submissions ?? []);
  const [assignmentComments, setAssignmentComments] = useState(saved?.assignmentComments ?? []);
  const [announcements, setAnnouncements] = useState(saved?.announcements ?? []);
  const [seenAnnouncements, setSeenAnnouncements] = useState(saved?.seenAnnouncements ?? {});
  const [roomMessages, setRoomMessages] = useState(saved?.roomMessages ?? []);
  const [palettePrefs, setPalettePrefs] = useState(() => loadPalettePrefs());
  const [syncError, setSyncError] = useState('');
  const [loadingModuleId, setLoadingModuleId] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [passwordRecovery, setPasswordRecovery] = useState(false);

  const hydratedUserRef = useRef('');
  const seenAnnouncementsRef = useRef(seenAnnouncements);
  seenAnnouncementsRef.current = seenAnnouncements;

  // Resolve each room's assigned teacher name(s) dynamically from memberships + users (O(n))
  const rooms = useMemo(() => {
    const userMap = new Map(users.map((u) => [u.id, u.full_name]));
    const teachersByRoom = new Map();
    for (const m of memberships) {
      if (m.role_in_room !== 'teacher') continue;
      const name = userMap.get(m.user_id);
      if (!name) continue;
      const list = teachersByRoom.get(m.room_id) || [];
      list.push(name);
      teachersByRoom.set(m.room_id, list);
    }
    return rawRooms.map((r) => {
      const assigned = teachersByRoom.get(r.id);
      return {
        ...r,
        instructor: assigned?.length ? assigned.join(', ') : r.instructor || 'Unassigned',
      };
    });
  }, [rawRooms, memberships, users]);

  useEffect(() => {
    applyPaletteToDocument(palettePrefs);
  }, [palettePrefs]);

  const updatePalettePrefs = useCallback((next) => {
    savePalettePrefs(next);
    setPalettePrefs(next);
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    function onStorage(e) {
      if (e.key !== STORAGE_KEY) return;
      try {
        const parsed = e.newValue ? JSON.parse(e.newValue) : null;
        if (!parsed?.user) setUser(null);
      } catch {
        setUser(null);
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          user,
          users,
          rooms: rawRooms,
          memberships,
          modules,
          reviewerItems,
          decks,
          cards,
          assignments,
          submissions,
          assignmentComments,
          announcements,
          seenAnnouncements,
          roomMessages,
        })
      );
    } catch {
      // Ignore storage quota errors in restricted environments
    }
  }, [
    user,
    users,
    rawRooms,
    memberships,
    modules,
    reviewerItems,
    decks,
    cards,
    assignments,
    submissions,
    assignmentComments,
    announcements,
    seenAnnouncements,
    roomMessages,
  ]);

  const hydrateFromSupabase = useCallback(async (profile, { force = false } = {}) => {
    if (!isSupabaseConfigured || !profile) return;
    if (!force && hydratedUserRef.current === profile.id) return;
    hydratedUserRef.current = profile.id;
    if (force) setRefreshing(true);
    try {
      const snap = await fetchWorkspaceSnapshot(profile);
      setUsers(snap.users);
      setRawRooms(snap.rooms);
      setMemberships(snap.memberships);
      // Preserve already-parsed pages in memory during background Realtime refreshes
      setModules((prev) => {
        const cachedPages = new Map(prev.filter((m) => m.pages).map((m) => [m.id, m.pages]));
        return snap.modules.map((m) => {
          const pages = cachedPages.get(m.id);
          return pages ? { ...m, pages, total_pages: pages.length } : m;
        });
      });
      setReviewerItems(snap.reviewerItems);
      setDecks(snap.decks);
      setCards(snap.cards);
      setAssignments(snap.assignments);
      setSubmissions(snap.submissions);
      setAssignmentComments(snap.assignmentComments);
      setAnnouncements(snap.announcements || []);
      setSeenAnnouncements({ [profile.id]: snap.seenAnnouncementIds || [] });
      setRoomMessages(snap.roomMessages || []);
      setSyncError('');
    } catch (err) {
      if (!force) hydratedUserRef.current = '';
      setSyncError(err.message || 'Failed to sync workspace data.');
    } finally {
      if (force) setRefreshing(false);
    }
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (!user || !isSupabaseConfigured) return;
    await hydrateFromSupabase(user, { force: true });
  }, [user, hydrateFromSupabase]);

  const clearWorkspaceData = useCallback(() => {
    setUsers([]);
    setRawRooms([]);
    setMemberships([]);
    setModules([]);
    setReviewerItems([]);
    setDecks([]);
    setCards([]);
    setAssignments([]);
    setSubmissions([]);
    setAssignmentComments([]);
    setAnnouncements([]);
    setSeenAnnouncements({});
    setRoomMessages([]);
    setPasswordRecovery(false);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let active = true;

    async function loadProfile(authUser) {
      if (!authUser || !active) return;
      const profile = await fetchProfileById(authUser.id);
      if (!active) return;
      if (profile) {
        await hydrateFromSupabase(profile);
        if (active) setUser(profile);
      }
    }

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (data.session?.user) await loadProfile(data.session.user);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
      }
      if (session?.user) {
        loadProfile(session.user);
      } else {
        hydratedUserRef.current = '';
        clearWorkspaceData();
        setUser(null);
      }
    });

    return () => {
      active = false;
      authSub?.subscription?.unsubscribe();
    };
  }, [hydrateFromSupabase, clearWorkspaceData]);

  // Live Supabase Realtime: patch live tables directly from payload (no 14-query refresh storm)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !user?.id) return;

    function applyRealtime(setter, payload, { mapRow, sortBy } = {}) {
      if (payload.eventType === 'DELETE') {
        const deletedId = payload.old?.id;
        if (!deletedId) return;
        setter((prev) => prev.filter((item) => item.id !== deletedId));
        return;
      }
      const row = payload.new;
      if (!row?.id) return;
      setter((prev) => {
        const existing = prev.find((item) => item.id === row.id);
        const nextRow = mapRow ? mapRow(row, existing) : row;
        const next = existing
          ? prev.map((item) => (item.id === row.id ? nextRow : item))
          : [...prev, nextRow];
        return sortBy ? [...next].sort(sortBy) : next;
      });
    }

    const byCreatedAsc = (a, b) => new Date(a.created_at) - new Date(b.created_at);
    const byCreatedDesc = (a, b) => new Date(b.created_at) - new Date(a.created_at);
    const byDueAsc = (a, b) => new Date(a.due_at) - new Date(b.due_at);
    const byPinnedAnnouncement = (a, b) =>
      Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || byCreatedDesc(a, b);

    const channel = supabase
      .channel(`workspace-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_messages' }, (payload) =>
        applyRealtime(setRoomMessages, payload, { sortBy: byCreatedAsc })
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, (payload) =>
        applyRealtime(setAnnouncements, payload, { sortBy: byPinnedAnnouncement })
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'modules' }, (payload) =>
        applyRealtime(setModules, payload, {
          mapRow: (row, existing) => ({
            ...row,
            updated_at: row.created_at?.slice(0, 10) || existing?.updated_at || '',
            total_pages: row.total_pages || existing?.total_pages || 1,
            notes_text: row.notes_text || null,
            has_official_deck: existing?.has_official_deck ?? false,
            pages: existing?.pages || null,
          }),
          sortBy: byCreatedDesc,
        })
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assignments' }, (payload) =>
        applyRealtime(setAssignments, payload, { sortBy: byDueAsc })
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'assignment_submissions' },
        (payload) => applyRealtime(setSubmissions, payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'assignment_comments' },
        (payload) => applyRealtime(setAssignmentComments, payload, { sortBy: byCreatedAsc })
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  async function signIn({ email, password }) {
    const normalized = email.trim().toLowerCase();
    const emailLimit = checkRateLimit(`auth:${normalized}`, AUTH_LIMIT);
    const globalLimit = checkRateLimit('auth:global', AUTH_LIMIT);
    if (!emailLimit.allowed || !globalLimit.allowed) {
      const retryAfterSec = Math.max(emailLimit.retryAfterSec, globalLimit.retryAfterSec);
      return {
        error: `Too many sign-in attempts. Try again in ${retryAfterSec}s.`,
        retryAfterSec,
      };
    }

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalized,
        password,
      });
      if (error) {
        return recordAuthFailure(normalized, error.message);
      }
      const profile = await fetchProfileById(data.user.id);
      if (!profile) {
        return { error: 'Account profile not found. Contact your administrator.' };
      }
      clearRateLimit(`auth:${normalized}`);
      clearRateLimit('auth:global');
      await hydrateFromSupabase(profile);
      setUser(profile);
      return { user: profile };
    }

    const found = users.find((u) => u.email.toLowerCase() === normalized);
    if (!found) {
      return recordAuthFailure(
        normalized,
        'Invalid email or password. Create an account or choose a demo account below.'
      );
    }

    if (found.password_hash) {
      const digest = await hashPassword(normalized, password);
      if (digest !== found.password_hash) {
        return recordAuthFailure(normalized, 'Invalid email or password.');
      }
    }

    clearRateLimit(`auth:${normalized}`);
    clearRateLimit('auth:global');
    setUser(found);
    return { user: found };
  }

  async function signUp({ fullName, email, password, role }) {
    const normalized = email.trim().toLowerCase();
    const cleanName = fullName.trim();

    if (String(password || '').length < 8) {
      return { error: 'Password must be at least 8 characters.' };
    }

    const signupLimit = checkRateLimit('signup:global', SIGNUP_LIMIT);
    if (!signupLimit.allowed) {
      return {
        error: `Account creation rate limit reached. Try again in ${signupLimit.retryAfterSec}s.`,
        retryAfterSec: signupLimit.retryAfterSec,
      };
    }

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signUp({
        email: normalized,
        password,
        options: { data: { full_name: cleanName } },
      });
      if (error) {
        const hit = recordRateLimitHit('signup:global', SIGNUP_LIMIT);
        return hit.retryAfterSec > 0
          ? { error: `Account creation rate limit reached. Try again in ${hit.retryAfterSec}s.`, retryAfterSec: hit.retryAfterSec }
          : { error: error.message };
      }
      recordRateLimitHit('signup:global', SIGNUP_LIMIT);
      if (!data.session) {
        return { notice: 'Account created! Please confirm your email address, then sign in.' };
      }
      const profile = await fetchProfileById(data.user.id);
      const activeProfile = profile || {
        id: data.user.id,
        email: normalized,
        full_name: cleanName,
        role: 'student',
      };
      await hydrateFromSupabase(activeProfile);
      setUser(activeProfile);
      return { user: activeProfile };
    }

    if (users.some((u) => u.email.toLowerCase() === normalized)) {
      recordRateLimitHit('signup:global', SIGNUP_LIMIT);
      return { error: 'An account with this email already exists. Switch to Sign in instead.' };
    }

    recordRateLimitHit('signup:global', SIGNUP_LIMIT);
    const passwordHash = await hashPassword(normalized, password);
    const created = {
      id: `u-${Date.now()}`,
      email: normalized,
      full_name: cleanName,
      role,
      password_hash: passwordHash,
    };
    setUsers((prev) => [...prev, created]);
    setUser(created);
    return { user: created };
  }

  function enterPreviewRole(role) {
    const source = users.length ? users : PREVIEW_USERS;
    const match = source.find((u) => u.role === role) || PREVIEW_USERS.find((u) => u.role === role);
    if (match) {
      if (!users.length) setUsers(PREVIEW_USERS);
      setUser(match);
    }
    return match;
  }

  async function signOut() {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
      clearWorkspaceData();
    }
    hydratedUserRef.current = '';
    setUser(null);
  }

  async function requestPasswordReset(email) {
    const normalized = (email || '').trim().toLowerCase();
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      return { error: 'Enter your valid email address above first, then click Forgot password.' };
    }
    if (!isSupabaseConfigured || !supabase) {
      return { notice: 'Use your registered email and password, or choose a demo account below.' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(normalized, {
      redirectTo: `${window.location.origin}/login`,
    });
    if (error) return { error: error.message || 'Could not send password reset email.' };
    return { notice: `Password reset instructions sent to ${normalized}. Check your inbox.` };
  }

  async function completePasswordReset(newPassword) {
    if (String(newPassword || '').length < 8) {
      return { error: 'Password must be at least 8 characters.' };
    }
    if (!supabase) return { error: 'Password recovery unavailable.' };
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { error: error.message || 'Could not update password.' };
    setPasswordRecovery(false);
    return { ok: true };
  }

  async function updateUserRole(targetUserId, nextRole) {
    if (!user || user.role !== 'admin') {
      return { error: 'Only admins can update user roles.' };
    }
    if (!['admin', 'teacher', 'student'].includes(nextRole)) {
      return { error: 'Invalid role selected.' };
    }
    if (targetUserId === user.id && nextRole !== 'admin') {
      return { error: 'You cannot demote your own admin account.' };
    }
    if (isSupabaseConfigured && supabase) {
      try {
        const updated = await dbUpdateUserRole(targetUserId, nextRole);
        setUsers((prev) => prev.map((u) => (u.id === targetUserId ? { ...u, ...updated } : u)));
        return { user: updated };
      } catch (err) {
        return { error: err.message };
      }
    }
    setUsers((prev) => prev.map((u) => (u.id === targetUserId ? { ...u, role: nextRole } : u)));
    return { ok: true };
  }

  async function updateMyProfile({ fullName, newPassword }) {
    if (!user) return { error: 'Sign in to update your profile.' };
    const cleanName = (fullName || '').trim();
    if (cleanName.length < 2) {
      return { error: 'Display name must be at least 2 characters.' };
    }
    if (newPassword && String(newPassword).length < 8) {
      return { error: 'New password must be at least 8 characters.' };
    }

    if (isSupabaseConfigured && supabase) {
      try {
        let updatedProfile = user;
        if (cleanName !== user.full_name) {
          updatedProfile = await dbUpdateProfileName(user.id, cleanName);
          await supabase.auth.updateUser({ data: { full_name: cleanName } }).catch(() => {});
        }
        if (newPassword) {
          const { error: pwErr } = await supabase.auth.updateUser({ password: newPassword });
          if (pwErr) return { error: pwErr.message };
        }
        setUser(updatedProfile);
        setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, ...updatedProfile } : u)));
        return { user: updatedProfile };
      } catch (err) {
        return { error: err.message };
      }
    }

    const updated = { ...user, full_name: cleanName };
    if (newPassword) {
      updated.password_hash = await hashPassword(user.email.toLowerCase(), newPassword);
    }
    setUser(updated);
    setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, ...updated } : u)));
    return { user: updated };
  }

  // Admin actions
  async function createRoom({ code, name, description }) {
    if (isSupabaseConfigured && supabase && user) {
      try {
        const room = await dbCreateRoom({ code, name, description, userId: user.id });
        setRawRooms((prev) => [room, ...prev]);
        return { room };
      } catch (err) {
        return { error: err.message };
      }
    }

    const room = {
      id: `room-${Date.now()}`,
      code: code.trim().toUpperCase(),
      name: name.trim(),
      description: description.trim(),
    };
    setRawRooms((prev) => [room, ...prev]);
    return { room };
  }

  async function updateRoom(roomId, { code, name, description }) {
    const cleanCode = (code || '').trim().toUpperCase();
    const cleanName = (name || '').trim();
    const cleanDesc = (description || '').trim();
    if (!cleanCode || !cleanName) return { error: 'Room code and course title are required.' };

    if (isSupabaseConfigured && supabase) {
      try {
        const updated = await dbUpdateRoom(roomId, {
          code: cleanCode,
          name: cleanName,
          description: cleanDesc,
        });
        setRawRooms((prev) => prev.map((r) => (r.id === roomId ? { ...r, ...updated } : r)));
        return { room: updated };
      } catch (err) {
        return { error: err.message };
      }
    }

    setRawRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, code: cleanCode, name: cleanName, description: cleanDesc } : r))
    );
    return { room: { id: roomId, code: cleanCode, name: cleanName, description: cleanDesc } };
  }

  async function deleteRoom(roomId) {
    const removedModIds = new Set(modules.filter((m) => m.room_id === roomId).map((m) => m.id));
    const removedAsgnIds = new Set(assignments.filter((a) => a.room_id === roomId).map((a) => a.id));

    if (isSupabaseConfigured && supabase) {
      const modulePaths = modules.filter((m) => m.room_id === roomId && m.file_path).map((m) => m.file_path);
      const submissionPaths = submissions
        .filter((s) => removedAsgnIds.has(s.assignment_id))
        .flatMap((s) => (Array.isArray(s.attachments) ? s.attachments : []))
        .map((a) => a.file_path)
        .filter(Boolean);
      try {
        await dbDeleteRoom(roomId, { modulePaths, submissionPaths });
      } catch (err) {
        setSyncError(err.message);
        return { error: err.message };
      }
    }
    setRawRooms((prev) => prev.filter((r) => r.id !== roomId));
    setMemberships((prev) => prev.filter((m) => m.room_id !== roomId));
    setAnnouncements((prev) => prev.filter((a) => a.room_id !== roomId));
    setRoomMessages((prev) => prev.filter((m) => m.room_id !== roomId));
    if (removedModIds.size) {
      setModules((prev) => prev.filter((m) => m.room_id !== roomId));
      setReviewerItems((prev) => prev.filter((r) => !removedModIds.has(r.module_id)));
      setDecks((prev) => prev.filter((d) => !removedModIds.has(d.module_id)));
      setCards((prev) => prev.filter((c) => !removedModIds.has(c.module_id)));
    }
    if (removedAsgnIds.size) {
      setAssignments((prev) => prev.filter((a) => a.room_id !== roomId));
      setSubmissions((prev) => prev.filter((s) => !removedAsgnIds.has(s.assignment_id)));
      setAssignmentComments((prev) => prev.filter((c) => !removedAsgnIds.has(c.assignment_id)));
    }
    return {};
  }

  async function toggleRoomMember(roomId, targetUserId, roleInRoom) {
    const existing = memberships.find((m) => m.room_id === roomId && m.user_id === targetUserId);

    if (isSupabaseConfigured && supabase) {
      try {
        const created = await dbToggleRoomMember({
          roomId,
          userId: targetUserId,
          roleInRoom,
          existingId: existing?.id,
        });
        setMemberships((prev) =>
          existing ? prev.filter((m) => m.id !== existing.id) : [...prev, created]
        );
        return {};
      } catch (err) {
        setSyncError(err.message);
        return { error: err.message };
      }
    }

    setMemberships((prev) => {
      if (existing) return prev.filter((m) => m.id !== existing.id);
      return [
        ...prev,
        {
          id: `rm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          room_id: roomId,
          user_id: targetUserId,
          role_in_room: roleInRoom,
        },
      ];
    });
    return {};
  }

  // Teacher & document parsing actions
  async function uploadModule({ roomId, title, fileType, file, sampleText }) {
    let actualType = ['pdf', 'docx', 'pptx'].includes(fileType) ? fileType : 'pdf';
    let pages;

    try {
      if (file) {
        const parsed = await parseDocumentFile(file, actualType);
        actualType = parsed.fileType;
        pages = parsed.pages;
      } else {
        pages = parsePlainTextFallback(title, sampleText);
      }
    } catch (err) {
      return { error: err.message || 'Failed to parse uploaded document.' };
    }

    if (isSupabaseConfigured && supabase && user) {
      try {
        const row = await dbUploadModule({
          roomId,
          userId: user.id,
          title,
          file,
          fileType: actualType,
          totalPages: pages.length,
          notesText: file ? null : (sampleText || '').trim(),
        });
        const mod = {
          ...row,
          uploaded_by: user.full_name,
          updated_at: row.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
          total_pages: pages.length,
          has_official_deck: false,
          pages,
        };
        setModules((prev) => [mod, ...prev]);
        return { module: mod };
      } catch (err) {
        return { error: err.message };
      }
    }

    const mod = {
      id: `mod-${Date.now()}`,
      room_id: roomId,
      title: title.trim(),
      file_type: actualType,
      file_path: file ? `${roomId}/${crypto.randomUUID()}.${actualType}` : '',
      notes_text: file ? null : (sampleText || '').trim(),
      uploaded_by: user?.full_name || 'Instructor',
      updated_at: new Date().toISOString().slice(0, 10),
      total_pages: pages.length,
      has_official_deck: false,
      pages,
    };
    setModules((prev) => [mod, ...prev]);
    return { module: mod };
  }

  async function deleteModule(moduleId) {
    const target = modules.find((m) => m.id === moduleId);
    if (!target) return { error: 'Module not found.' };
    if (isSupabaseConfigured && supabase) {
      try {
        await dbDeleteModule(moduleId, target.file_path);
      } catch (err) {
        setSyncError(err.message);
        return { error: err.message };
      }
    }
    setModules((prev) => prev.filter((m) => m.id !== moduleId));
    setReviewerItems((prev) => prev.filter((r) => r.module_id !== moduleId));
    setDecks((prev) => prev.filter((d) => d.module_id !== moduleId));
    setCards((prev) => prev.filter((c) => c.module_id !== moduleId));
    return {};
  }

  const loadModulePages = useCallback(
    async (moduleId) => {
      const mod = modules.find((m) => m.id === moduleId);
      if (!mod || mod.pages) return mod?.pages || null;

      if (!isSupabaseConfigured || !supabase || !mod.file_path || mod.notes_text) {
        const fallback = parsePlainTextFallback(mod.title, mod.notes_text || '');
        setModules((prev) =>
          prev.map((m) => (m.id === moduleId ? { ...m, pages: fallback, total_pages: fallback.length } : m))
        );
        return fallback;
      }

      setLoadingModuleId(moduleId);
      try {
        const blob = await dbDownloadModuleBlob(mod.file_path);
        const parsed = await parseDocumentFile(blob, mod.file_type);
        setModules((prev) =>
          prev.map((m) =>
            m.id === moduleId ? { ...m, pages: parsed.pages, total_pages: parsed.pages.length } : m
          )
        );
        return parsed.pages;
      } catch (err) {
        const errPages = parsePlainTextFallback(
          mod.title,
          `Could not load module content (${err.message}).`
        );
        setModules((prev) =>
          prev.map((m) => (m.id === moduleId ? { ...m, pages: errPages } : m))
        );
        return errPages;
      } finally {
        setLoadingModuleId('');
      }
    },
    [modules]
  );

  async function publishOfficialDeck(moduleId) {
    let mod = modules.find((m) => m.id === moduleId);
    if (!mod) return { count: 0 };

    if (!mod.pages) {
      const loadedPages = await loadModulePages(moduleId);
      mod = { ...mod, pages: loadedPages || [] };
    }

    let deck = decks.find((d) => d.module_id === moduleId && d.is_official);
    const deckTitle = `Class Deck · ${mod.title.replace(/^Module\s+\d+:\s*/i, '')}`;

    if (!deck) {
      if (isSupabaseConfigured && supabase && user) {
        try {
          deck = await dbCreateDeck({
            moduleId,
            userId: user.id,
            title: deckTitle,
            isOfficial: true,
          });
          setDecks((prev) => [deck, ...prev]);
        } catch (err) {
          return { count: 0, error: err.message };
        }
      } else {
        deck = {
          id: `deck-off-${Date.now()}`,
          module_id: moduleId,
          title: deckTitle,
          is_official: true,
          created_by: user?.full_name || 'Instructor',
        };
        setDecks((prev) => [deck, ...prev]);
      }
    }

    const extracted = extractCardsFromModule(mod, deck.id);
    const existing = new Set(
      cards.filter((c) => c.deck_id === deck.id).map((c) => c.front.toLowerCase())
    );
    const unique = extracted.filter((c) => !existing.has(c.front.toLowerCase()));

    if (unique.length > 0) {
      if (isSupabaseConfigured && supabase) {
        try {
          const inserted = await dbInsertCards(unique);
          setCards((prev) => [...hydrateInsertedCards(inserted, moduleId), ...prev]);
        } catch (err) {
          return { count: 0, error: err.message };
        }
      } else {
        setCards((prev) => [...unique, ...prev]);
      }
    }

    setModules((prev) => prev.map((m) => (m.id === moduleId ? { ...m, has_official_deck: true } : m)));
    return { count: unique.length };
  }

  // Student workspace actions
  async function persistModuleReviewer(moduleId, nextModuleItems) {
    if (!isSupabaseConfigured || !supabase || !user) return;
    const mod = modules.find((m) => m.id === moduleId);
    try {
      await dbSaveReviewer({
        moduleId,
        userId: user.id,
        title: `${mod?.title || 'Module'} Reviewer`,
        items: nextModuleItems,
      });
    } catch (err) {
      setSyncError(err.message);
    }
  }

  function runReviewerGenerator(moduleId) {
    const mod = modules.find((m) => m.id === moduleId);
    if (!mod) return 0;
    const generated = generateExtractiveReviewer(mod);
    const otherModules = reviewerItems.filter((item) => item.module_id !== moduleId);
    const manual = reviewerItems.filter(
      (item) =>
        item.module_id === moduleId &&
        !item.id?.startsWith('rev-gen-') &&
        !item.label?.includes('TF-IDF') &&
        !item.label?.includes('Key point')
    );
    const nextModuleItems = [...generated, ...manual];
    setReviewerItems([...nextModuleItems, ...otherModules]);
    persistModuleReviewer(moduleId, nextModuleItems);
    return generated.length;
  }

  function addReviewerLine({ moduleId, pageNumber, text, anchor }) {
    const clean = text.trim();
    if (!clean) return;
    const newItem = {
      id: `rev-${Date.now()}`,
      module_id: moduleId,
      page_number: pageNumber,
      kind: 'reviewer',
      label: 'Reviewer · Highlighted',
      anchor: anchor || clean.slice(0, 56),
      text: clean,
    };
    const nextAll = [newItem, ...reviewerItems];
    setReviewerItems(nextAll);
    persistModuleReviewer(
      moduleId,
      nextAll.filter((i) => i.module_id === moduleId)
    );
  }

  function pruneReviewerItem(id) {
    const target = reviewerItems.find((i) => i.id === id);
    const nextAll = reviewerItems.filter((item) => item.id !== id);
    setReviewerItems(nextAll);
    if (target) {
      persistModuleReviewer(
        target.module_id,
        nextAll.filter((i) => i.module_id === target.module_id)
      );
    }
  }

  async function addCard({ moduleId, deckId, front, back, pageNumber, anchor }) {
    let targetDeckId = deckId;
    if (!targetDeckId) {
      const existingPersonal = decks.find((d) => d.module_id === moduleId && !d.is_official);
      if (existingPersonal) {
        targetDeckId = existingPersonal.id;
      } else if (isSupabaseConfigured && supabase && user) {
        try {
          const createdDeck = await dbCreateDeck({
            moduleId,
            userId: user.id,
            title: 'Personal Study Deck',
            isOfficial: false,
          });
          setDecks((prev) => [...prev, createdDeck]);
          targetDeckId = createdDeck.id;
        } catch (err) {
          setSyncError(err.message);
          return null;
        }
      } else {
        const createdDeck = {
          id: `deck-p-${Date.now()}`,
          module_id: moduleId,
          title: 'Personal Study Deck',
          is_official: false,
          created_by: user?.full_name || 'Student',
        };
        setDecks((prev) => [...prev, createdDeck]);
        targetDeckId = createdDeck.id;
      }
    }

    const baseCard = {
      id: `card-${Date.now()}`,
      deck_id: targetDeckId,
      module_id: moduleId,
      front: front.trim(),
      back: back.trim(),
      anchor: anchor || front.trim(),
      page_number: Number(pageNumber) || 1,
      stability: 0,
      difficulty: 0,
      elapsed_days: 0,
      scheduled_days: 0,
      reps: 0,
      lapses: 0,
      state: 0,
      due_label: 'Due now',
    };

    if (isSupabaseConfigured && supabase) {
      try {
        const [inserted] = await dbInsertCards([baseCard]);
        const savedCard = { ...baseCard, ...inserted };
        setCards((prev) => [savedCard, ...prev]);
        return savedCard;
      } catch (err) {
        setSyncError(err.message);
        return null;
      }
    }

    setCards((prev) => [baseCard, ...prev]);
    return baseCard;
  }

  async function updateCard(cardId, updates) {
    setCards((prev) => prev.map((c) => (c.id === cardId ? { ...c, ...updates } : c)));
    if (isSupabaseConfigured && supabase) {
      try {
        await dbUpdateCard(cardId, updates);
      } catch (err) {
        setSyncError(err.message);
      }
    }
  }

  async function deleteCard(cardId) {
    setCards((prev) => prev.filter((c) => c.id !== cardId));
    if (isSupabaseConfigured && supabase) {
      try {
        await dbDeleteCard(cardId);
      } catch (err) {
        setSyncError(err.message);
      }
    }
  }

  async function rateCard(cardId, rating) {
    const current = cards.find((c) => c.id === cardId);
    if (!current) return;
    const updated = scheduleFsrsCard(current, rating);
    setCards((prev) => prev.map((c) => (c.id === cardId ? updated : c)));

    if (isSupabaseConfigured && supabase && user) {
      try {
        await dbUpsertCardProgress(user.id, updated);
      } catch (err) {
        setSyncError(err.message);
      }
    }
  }

  async function runRegexExtractor(moduleId) {
    let mod = modules.find((m) => m.id === moduleId);
    if (!mod) return 0;
    if (!mod.pages) {
      const loadedPages = await loadModulePages(moduleId);
      mod = { ...mod, pages: loadedPages || [] };
    }

    let personalDeck = decks.find((d) => d.module_id === moduleId && !d.is_official);
    if (!personalDeck) {
      if (isSupabaseConfigured && supabase && user) {
        try {
          personalDeck = await dbCreateDeck({
            moduleId,
            userId: user.id,
            title: 'Extracted Terms',
            isOfficial: false,
          });
        } catch (err) {
          setSyncError(err.message);
          return 0;
        }
      } else {
        personalDeck = {
          id: `deck-rx-${Date.now()}`,
          module_id: moduleId,
          title: 'Extracted Terms',
          is_official: false,
          created_by: user?.full_name || 'Student',
        };
      }
      setDecks((prev) => [...prev, personalDeck]);
    }

    const extracted = extractCardsFromModule(mod, personalDeck.id);
    const existingFronts = new Set(
      cards.filter((c) => c.module_id === moduleId).map((c) => c.front.toLowerCase())
    );
    const fresh = extracted.filter((c) => !existingFronts.has(c.front.toLowerCase()));
    if (!fresh.length) return 0;

    if (isSupabaseConfigured && supabase) {
      try {
        const inserted = await dbInsertCards(fresh);
        const hydrated = hydrateInsertedCards(inserted, moduleId);
        setCards((prev) => [...hydrated, ...prev]);
        return hydrated.length;
      } catch (err) {
        setSyncError(err.message);
        return 0;
      }
    }

    setCards((prev) => [...fresh, ...prev]);
    return fresh.length;
  }

  // Assignment & grading actions
  function validateAssignmentFields({ title, dueAt, maxScore }) {
    const cleanTitle = (title || '').trim();
    if (!cleanTitle || !dueAt) return { error: 'Title and due date are required.' };
    const parsedDue = new Date(dueAt);
    if (Number.isNaN(parsedDue.getTime())) return { error: 'Please choose a valid due date and time.' };
    const numericMax =
      maxScore === '' || maxScore === null || maxScore === undefined ? null : Number(maxScore);
    if (numericMax !== null && (!Number.isFinite(numericMax) || numericMax <= 0)) {
      return { error: 'Max score must be a positive number, or leave blank for custom grading.' };
    }
    return { cleanTitle, isoDue: parsedDue.toISOString(), numericMax };
  }

  async function createAssignment({ roomId, title, instructions, dueAt, maxScore }) {
    if (!roomId) return { error: 'Title, course room, and due date are required.' };
    const valid = validateAssignmentFields({ title, dueAt, maxScore });
    if (valid.error) return { error: valid.error };

    if (isSupabaseConfigured && supabase && user) {
      try {
        const created = await dbCreateAssignment({
          roomId,
          userId: user.id,
          title: valid.cleanTitle,
          instructions,
          dueAt: valid.isoDue,
          maxScore: valid.numericMax,
        });
        setAssignments((prev) => [...prev, created].sort((a, b) => new Date(a.due_at) - new Date(b.due_at)));
        return { assignment: created };
      } catch (err) {
        return { error: err.message };
      }
    }

    const created = {
      id: `asgn-${Date.now()}`,
      room_id: roomId,
      created_by: user?.id || null,
      title: valid.cleanTitle,
      instructions: (instructions || '').trim(),
      due_at: valid.isoDue,
      max_score: valid.numericMax,
      created_at: new Date().toISOString(),
    };
    setAssignments((prev) => [...prev, created].sort((a, b) => new Date(a.due_at) - new Date(b.due_at)));
    return { assignment: created };
  }

  async function updateAssignment(assignmentId, { title, instructions, dueAt, maxScore }) {
    const valid = validateAssignmentFields({ title, dueAt, maxScore });
    if (valid.error) return { error: valid.error };

    if (isSupabaseConfigured && supabase) {
      try {
        const updated = await dbUpdateAssignment(assignmentId, {
          title: valid.cleanTitle,
          instructions,
          dueAt: valid.isoDue,
          maxScore: valid.numericMax,
        });
        setAssignments((prev) =>
          prev
            .map((a) => (a.id === assignmentId ? updated : a))
            .sort((a, b) => new Date(a.due_at) - new Date(b.due_at))
        );
        return { assignment: updated };
      } catch (err) {
        return { error: err.message };
      }
    }

    let nextRow = null;
    setAssignments((prev) =>
      prev
        .map((a) => {
          if (a.id !== assignmentId) return a;
          nextRow = {
            ...a,
            title: valid.cleanTitle,
            instructions: (instructions || '').trim(),
            due_at: valid.isoDue,
            max_score: valid.numericMax,
          };
          return nextRow;
        })
        .sort((a, b) => new Date(a.due_at) - new Date(b.due_at))
    );
    return { assignment: nextRow };
  }

  async function deleteAssignment(assignmentId) {
    if (isSupabaseConfigured && supabase) {
      const submissionPaths = submissions
        .filter((s) => s.assignment_id === assignmentId)
        .flatMap((s) => (Array.isArray(s.attachments) ? s.attachments : []))
        .map((a) => a.file_path)
        .filter(Boolean);
      try {
        await dbDeleteAssignment(assignmentId, submissionPaths);
      } catch (err) {
        setSyncError(err.message);
        return { error: err.message };
      }
    }
    setAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
    setSubmissions((prev) => prev.filter((s) => s.assignment_id !== assignmentId));
    setAssignmentComments((prev) => prev.filter((c) => c.assignment_id !== assignmentId));
    return {};
  }

  function upsertSubmissionState(savedRow) {
    setSubmissions((prev) => {
      const idx = prev.findIndex(
        (s) => s.assignment_id === savedRow.assignment_id && s.student_id === savedRow.student_id
      );
      if (idx === -1) return [...prev, savedRow];
      const next = [...prev];
      next[idx] = savedRow;
      return next;
    });
  }

  async function uploadSubmissionAttachment({ roomId, assignmentId, file }) {
    if (!user) return { error: 'Sign in to attach files.' };
    if (!file) return { error: 'No file selected.' };
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!ALLOWED_SUBMISSION_EXTS.has(ext)) {
      return {
        error: `Unsupported file type ".${ext}". Allowed: pdf, png, jpg, webp, docx, pptx, txt, zip.`,
      };
    }
    if (file.size > SUBMISSION_MAX_BYTES) {
      return { error: 'File exceeds the 15 MB limit.' };
    }

    if (isSupabaseConfigured && supabase) {
      try {
        const filePath = await dbUploadSubmissionFile({
          roomId,
          assignmentId,
          studentId: user.id,
          file,
          ext,
        });
        return {
          attachment: {
            id: `att-${crypto.randomUUID()}`,
            kind: 'file',
            name: file.name,
            file_path: filePath,
            mime_type: file.type || '',
            size: file.size,
          },
        };
      } catch (err) {
        return { error: err.message };
      }
    }

    // Preview mode: store files <= 2 MB as Data URL so they persist across role switches; larger files use session Blob URL.
    // shortcut: localStorage caps around ~5 MB total, move to Supabase Storage bucket in production.
    let previewUrl = '';
    if (file.size <= 2 * 1024 * 1024) {
      previewUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
    } else {
      previewUrl = URL.createObjectURL(file);
    }

    return {
      attachment: {
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'file',
        name: file.name,
        url: previewUrl,
        mime_type: file.type || '',
        size: file.size,
      },
    };
  }

  async function openSubmissionAttachment(att) {
    if (!att) return;
    if (att.kind === 'link') {
      const safe = normalizeAttachmentUrl(att.url);
      if (safe) window.open(safe, '_blank', 'noopener,noreferrer');
      return;
    }

    let href = att.url || '';
    let revokeAfter = false;
    if (!href && att.file_path && isSupabaseConfigured && supabase) {
      try {
        const blob = await dbDownloadSubmissionBlob(att.file_path);
        href = URL.createObjectURL(blob);
        revokeAfter = true;
      } catch (err) {
        setSyncError(err.message || 'Could not download attachment.');
        return;
      }
    }
    if (!href) return;

    const canPreviewInline =
      att.mime_type?.startsWith('image/') ||
      att.mime_type === 'application/pdf' ||
      att.mime_type === 'text/plain' ||
      /\.(png|jpe?g|webp|pdf|txt)$/i.test(att.name || '');

    const anchor = document.createElement('a');
    anchor.href = href;
    if (canPreviewInline && !href.startsWith('data:')) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    } else {
      anchor.download = att.name || 'attachment';
    }
    anchor.click();
    if (revokeAfter) {
      setTimeout(() => URL.revokeObjectURL(href), 60_000);
    }
  }

  async function submitAssignment({
    assignmentId,
    content,
    attachments,
    studentFeeling,
    turnedIn = true,
  }) {
    if (!user) return { error: 'Sign in to submit work.' };
    const existing = submissions.find(
      (s) => s.assignment_id === assignmentId && s.student_id === user.id
    );
    const nextContent = content !== undefined ? content.trim() : existing?.content ?? '';
    const nextAttachments = Array.isArray(attachments)
      ? attachments
      : existing?.attachments ?? [];
    const nextFeeling =
      studentFeeling !== undefined ? studentFeeling : existing?.student_feeling ?? null;

    if (turnedIn && !nextContent && nextAttachments.length === 0) {
      return { error: 'Attach a file, add a link, or write a response before turning in.' };
    }

    const nextSubmittedAt =
      turnedIn === true
        ? new Date().toISOString()
        : turnedIn === false
        ? null
        : existing?.submitted_at ?? null;

    if (isSupabaseConfigured && supabase) {
      try {
        const savedRow = await dbSubmitAssignment({
          assignmentId,
          studentId: user.id,
          content: nextContent,
          attachments: nextAttachments,
          studentFeeling: nextFeeling,
          submittedAt: nextSubmittedAt,
        });
        upsertSubmissionState(savedRow);
        return { submission: savedRow };
      } catch (err) {
        return { error: err.message };
      }
    }

    const savedRow = {
      id: existing?.id || `sub-${Date.now()}`,
      assignment_id: assignmentId,
      student_id: user.id,
      content: nextContent,
      attachments: nextAttachments,
      student_feeling: nextFeeling,
      submitted_at: nextSubmittedAt,
      grade: existing?.grade ?? null,
      remarks: existing?.remarks ?? '',
      graded_by: existing?.graded_by ?? null,
      graded_at: existing?.graded_at ?? null,
    };
    upsertSubmissionState(savedRow);
    return { submission: savedRow };
  }

  async function addAssignmentComment({ assignmentId, studentId, body }) {
    if (!user) return { error: 'Sign in to post a remark.' };
    const clean = (body || '').trim();
    if (!clean) return { error: 'Write a message first.' };
    const rate = recordRateLimitHit(`post:${user.id}`, POST_LIMIT);
    if (!rate.allowed) {
      return { error: `Posting too quickly. Wait ${rate.retryAfterSec}s.` };
    }
    const targetStudentId = studentId || user.id;

    if (isSupabaseConfigured && supabase) {
      try {
        const created = await dbAddAssignmentComment({
          assignmentId,
          studentId: targetStudentId,
          authorId: user.id,
          authorRole: user.role,
          body: clean,
        });
        setAssignmentComments((prev) => [...prev, created]);
        return { comment: created };
      } catch (err) {
        return { error: err.message };
      }
    }

    const created = {
      id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      assignment_id: assignmentId,
      student_id: targetStudentId,
      author_id: user.id,
      author_role: user.role,
      body: clean,
      created_at: new Date().toISOString(),
    };
    setAssignmentComments((prev) => [...prev, created]);
    return { comment: created };
  }

  async function gradeSubmission({ assignmentId, studentId, grade, remarks }) {
    if (!user || (user.role !== 'teacher' && user.role !== 'admin')) {
      return { error: 'Only instructors can record grades.' };
    }
    const cleanGrade = grade === null || grade === undefined ? '' : String(grade).trim();
    const cleanRemarks = (remarks || '').trim();

    if (isSupabaseConfigured && supabase) {
      try {
        const savedRow = await dbGradeSubmission({
          assignmentId,
          studentId,
          grade: cleanGrade || null,
          remarks: cleanRemarks,
          graderId: user.id,
        });
        upsertSubmissionState(savedRow);
        return { submission: savedRow };
      } catch (err) {
        return { error: err.message };
      }
    }

    const existing = submissions.find(
      (s) => s.assignment_id === assignmentId && s.student_id === studentId
    );
    const savedRow = {
      id: existing?.id || `sub-${Date.now()}-${studentId}`,
      assignment_id: assignmentId,
      student_id: studentId,
      content: existing?.content ?? '',
      attachments: existing?.attachments ?? [],
      student_feeling: existing?.student_feeling ?? null,
      submitted_at: existing?.submitted_at ?? null,
      grade: cleanGrade || null,
      remarks: cleanRemarks,
      graded_by: user.id,
      graded_at: cleanGrade ? new Date().toISOString() : null,
    };
    upsertSubmissionState(savedRow);
    return { submission: savedRow };
  }

  // Announcements (synced to Supabase when configured, localStorage in preview mode)
  async function createAnnouncement({ roomId, title, body, pinned = false }) {
    if (!user || (user.role !== 'admin' && user.role !== 'teacher')) {
      return { error: 'Only admins and teachers can post announcements.' };
    }
    const rate = recordRateLimitHit(`post:${user.id}`, POST_LIMIT);
    if (!rate.allowed) {
      return { error: `Posting too quickly. Wait ${rate.retryAfterSec}s.` };
    }
    const cleanTitle = (title || '').trim();
    const cleanBody = (body || '').trim();
    if (!cleanTitle || !cleanBody) {
      return { error: 'Title and message are required.' };
    }
    const normalizedRoomId = user.role === 'admin' ? roomId || null : roomId;
    if (user.role === 'teacher' && !normalizedRoomId) {
      return { error: 'Choose a course room for your announcement.' };
    }

    if (isSupabaseConfigured && supabase) {
      try {
        const created = await dbCreateAnnouncement({
          roomId: normalizedRoomId,
          authorId: user.id,
          authorName: user.full_name,
          authorRole: user.role,
          title: cleanTitle,
          body: cleanBody,
          pinned: Boolean(pinned),
        });
        setAnnouncements((prev) => [created, ...prev]);
        return { announcement: created };
      } catch (err) {
        return { error: err.message };
      }
    }

    const created = {
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      room_id: normalizedRoomId,
      author_id: user.id,
      author_name: user.full_name,
      author_role: user.role,
      title: cleanTitle,
      body: cleanBody,
      pinned: Boolean(pinned),
      created_at: new Date().toISOString(),
    };
    setAnnouncements((prev) => [created, ...prev]);
    return { announcement: created };
  }

  async function togglePinAnnouncement(id) {
    if (!user) return;
    const target = announcements.find((a) => a.id === id);
    if (!target || !(user.role === 'admin' || target.author_id === user.id)) return;
    const nextPinned = !target.pinned;
    setAnnouncements((prev) =>
      prev.map((a) => (a.id === id ? { ...a, pinned: nextPinned } : a))
    );
    if (isSupabaseConfigured && supabase) {
      try {
        await dbTogglePinAnnouncement(id, nextPinned);
      } catch (err) {
        setAnnouncements((prev) =>
          prev.map((a) => (a.id === id ? { ...a, pinned: target.pinned } : a))
        );
        setSyncError(err.message);
      }
    }
  }

  async function deleteAnnouncement(id) {
    if (!user) return;
    const target = announcements.find((a) => a.id === id);
    if (!target || !(user.role === 'admin' || target.author_id === user.id)) return;
    setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    if (isSupabaseConfigured && supabase) {
      try {
        await dbDeleteAnnouncement(id);
      } catch (err) {
        setAnnouncements((prev) => [target, ...prev]);
        setSyncError(err.message);
      }
    }
  }

  const markAnnouncementsRead = useCallback(
    (ids) => {
      if (!user?.id || !ids?.length) return;
      const existing = seenAnnouncementsRef.current[user.id] || [];
      const seenSet = new Set(existing);
      const newlySeen = [];
      for (const id of ids) {
        if (!seenSet.has(id)) {
          seenSet.add(id);
          newlySeen.push(id);
        }
      }
      if (!newlySeen.length) return;
      const nextList = Array.from(seenSet);
      seenAnnouncementsRef.current = { ...seenAnnouncementsRef.current, [user.id]: nextList };
      setSeenAnnouncements((prev) => ({ ...prev, [user.id]: nextList }));
      if (isSupabaseConfigured && supabase) {
        dbMarkAnnouncementsRead(user.id, newlySeen).catch((err) => {
          setSyncError(err.message);
        });
      }
    },
    [user?.id]
  );

  // Room live chat actions (Student <-> Teacher)
  async function sendRoomMessage({ roomId, body }) {
    if (!user) return { error: 'Sign in to send a message.' };
    const clean = (body || '').trim();
    if (!clean || !roomId) return { error: 'Write a message first.' };
    const rate = recordRateLimitHit(`post:${user.id}`, POST_LIMIT);
    if (!rate.allowed) return { error: `Sending too quickly. Wait ${rate.retryAfterSec}s.` };

    if (isSupabaseConfigured && supabase) {
      try {
        const created = await dbSendRoomMessage({
          roomId,
          authorId: user.id,
          authorName: user.full_name,
          authorRole: user.role,
          body: clean,
        });
        setRoomMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
        return { message: created };
      } catch (err) {
        return { error: err.message };
      }
    }

    const created = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      room_id: roomId,
      author_id: user.id,
      author_name: user.full_name,
      author_role: user.role,
      body: clean,
      created_at: new Date().toISOString(),
    };
    setRoomMessages((prev) => [...prev, created]);
    return { message: created };
  }

  async function deleteRoomMessage(messageId) {
    if (!user) return;
    const target = roomMessages.find((m) => m.id === messageId);
    if (!target) return;
    setRoomMessages((prev) => prev.filter((m) => m.id !== messageId));
    if (isSupabaseConfigured && supabase) {
      try {
        await dbDeleteRoomMessage(messageId);
      } catch (err) {
        setRoomMessages((prev) =>
          [...prev, target].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
        );
        setSyncError(err.message);
      }
    }
  }

  const value = {
    isSupabaseConfigured,
    authLoading,
    passwordRecovery,
    syncError,
    loadingModuleId,
    refreshing,
    refreshWorkspace,
    user,
    users,
    rooms,
    memberships,
    modules,
    reviewerItems,
    decks,
    cards,
    assignments,
    submissions,
    assignmentComments,
    announcements,
    seenAnnouncements,
    roomMessages,
    palettePrefs,
    updatePalettePrefs,
    signIn,
    signUp,
    enterPreviewRole,
    signOut,
    requestPasswordReset,
    completePasswordReset,
    updateUserRole,
    updateMyProfile,
    createRoom,
    updateRoom,
    deleteRoom,
    toggleRoomMember,
    uploadModule,
    deleteModule,
    loadModulePages,
    publishOfficialDeck,
    runReviewerGenerator,
    addReviewerLine,
    pruneReviewerItem,
    addCard,
    updateCard,
    deleteCard,
    rateCard,
    runRegexExtractor,
    createAssignment,
    updateAssignment,
    deleteAssignment,
    uploadSubmissionAttachment,
    openSubmissionAttachment,
    submitAssignment,
    addAssignmentComment,
    gradeSubmission,
    createAnnouncement,
    togglePinAnnouncement,
    deleteAnnouncement,
    markAnnouncementsRead,
    sendRoomMessage,
    deleteRoomMessage,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
