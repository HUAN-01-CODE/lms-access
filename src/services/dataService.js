import { supabase } from './supabaseClient';
import { formatInterval } from '../engine/fsrsScheduler';

async function removeStoragePaths(bucket, paths) {
  const clean = (paths || []).filter(Boolean);
  if (!clean.length) return;
  // Best-effort cleanup so orphaned files don't block DB cascades if already removed
  await supabase.storage.from(bucket).remove(clean).catch(() => {});
}

/**
 * Fetches all workspace rows visible to the signed-in user under Supabase RLS.
 * Uses Map lookups for O(n) joins across memberships, decks, cards, and progress.
 */
export async function fetchWorkspaceSnapshot(profile) {
  const [
    profilesRes,
    roomsRes,
    membersRes,
    modulesRes,
    reviewersRes,
    decksRes,
    cardsRes,
    progressRes,
    assignmentsRes,
    submissionsRes,
    commentsRes,
    announcementsRes,
    announcementReadsRes,
    messagesRes,
  ] = await Promise.all([
    supabase.from('profiles').select('id, email, full_name, role').order('created_at', { ascending: false }),
    supabase.from('rooms').select('id, code, name, description, created_at').order('created_at', { ascending: false }),
    supabase.from('room_members').select('id, room_id, user_id, role_in_room'),
    supabase.from('modules').select('id, room_id, uploaded_by, title, file_path, file_type, total_pages, notes_text, created_at').order('created_at', { ascending: false }),
    supabase.from('reviewers').select('id, module_id, user_id, title, content'),
    supabase.from('decks').select('id, module_id, user_id, title, is_official, created_at').order('created_at', { ascending: false }),
    supabase.from('cards').select('id, deck_id, front, back, page_number, created_at').order('created_at', { ascending: false }),
    supabase.from('card_progress').select('card_id, due_date, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, state, last_review').eq('user_id', profile.id),
    supabase.from('assignments').select('id, room_id, created_by, title, instructions, due_at, max_score, created_at').order('due_at', { ascending: true }),
    supabase.from('assignment_submissions').select('id, assignment_id, student_id, content, attachments, student_feeling, submitted_at, grade, remarks, graded_by, graded_at'),
    supabase.from('assignment_comments').select('id, assignment_id, student_id, author_id, author_role, body, created_at').order('created_at', { ascending: true }),
    supabase.from('announcements').select('id, room_id, author_id, author_name, author_role, title, body, pinned, created_at').order('pinned', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('announcement_reads').select('announcement_id').eq('user_id', profile.id),
    supabase.from('room_messages').select('id, room_id, author_id, author_name, author_role, body, created_at').order('created_at', { ascending: false }).limit(250),
  ]);

  const errors = [
    profilesRes.error,
    roomsRes.error,
    membersRes.error,
    modulesRes.error,
    reviewersRes.error,
    decksRes.error,
    cardsRes.error,
    progressRes.error,
    assignmentsRes.error,
    submissionsRes.error,
    commentsRes.error,
    announcementsRes.error,
    announcementReadsRes.error,
    messagesRes.error,
  ].filter(Boolean);

  if (errors.length) {
    throw new Error(errors[0].message);
  }

  const decks = decksRes.data || [];
  const deckMap = new Map(decks.map((d) => [d.id, d]));
  const progressMap = new Map((progressRes.data || []).map((p) => [p.card_id, p]));
  const officialModuleIds = new Set(decks.filter((d) => d.is_official).map((d) => d.module_id));

  const reviewerItems = [];
  for (const rev of reviewersRes.data || []) {
    const items = Array.isArray(rev.content) ? rev.content : rev.content?.items || [];
    for (const item of items) {
      reviewerItems.push({ ...item, module_id: rev.module_id });
    }
  }

  const now = new Date();
  const cards = (cardsRes.data || []).map((c) => {
    const deck = deckMap.get(c.deck_id);
    const prog = progressMap.get(c.id);
    const dueDate = prog?.due_date ? new Date(prog.due_date) : null;
    const isDueNow = !dueDate || dueDate <= now;
    return {
      ...c,
      module_id: deck?.module_id || '',
      anchor: c.front,
      due_date: prog?.due_date || null,
      stability: prog?.stability ?? 0,
      difficulty: prog?.difficulty ?? 0,
      elapsed_days: prog?.elapsed_days ?? 0,
      scheduled_days: prog?.scheduled_days ?? 0,
      reps: prog?.reps ?? 0,
      lapses: prog?.lapses ?? 0,
      state: prog?.state ?? 0,
      last_review: prog?.last_review || null,
      due_label: isDueNow ? 'Due now' : `In ${formatInterval(dueDate, now)}`,
    };
  });

  const modules = (modulesRes.data || []).map((m) => ({
    ...m,
    updated_at: m.created_at?.slice(0, 10) || '',
    total_pages: m.total_pages || 1,
    notes_text: m.notes_text || null,
    has_official_deck: officialModuleIds.has(m.id),
    pages: null, // Downloaded & parsed client-side on demand when opened
  }));

  return {
    users: profilesRes.data?.length ? profilesRes.data : [profile],
    rooms: (roomsRes.data || []).map((r) => ({ ...r, instructor: 'Unassigned' })),
    memberships: membersRes.data || [],
    modules,
    reviewerItems,
    decks,
    cards,
    assignments: assignmentsRes.data || [],
    submissions: submissionsRes.data || [],
    assignmentComments: commentsRes.data || [],
    announcements: announcementsRes.data || [],
    seenAnnouncementIds: (announcementReadsRes.data || []).map((r) => r.announcement_id),
    roomMessages: [...(messagesRes.data || [])].reverse(),
  };
}

export async function dbCreateRoom({ code, name, description, userId }) {
  const { data, error } = await supabase
    .from('rooms')
    .insert({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      description: description.trim(),
      created_by: userId,
    })
    .select('id, code, name, description, created_at')
    .single();
  if (error) throw new Error(error.message);
  return { ...data, instructor: 'Unassigned' };
}

export async function dbUpdateRoom(roomId, { code, name, description }) {
  const { data, error } = await supabase
    .from('rooms')
    .update({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      description: (description || '').trim(),
    })
    .eq('id', roomId)
    .select('id, code, name, description, created_at')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function dbDeleteRoom(roomId, { modulePaths = [], submissionPaths = [] } = {}) {
  const { error } = await supabase.from('rooms').delete().eq('id', roomId);
  if (error) throw new Error(error.message);
  await Promise.all([
    removeStoragePaths('modules', modulePaths),
    removeStoragePaths('submissions', submissionPaths),
  ]);
}

export async function dbToggleRoomMember({ roomId, userId, roleInRoom, existingId }) {
  if (existingId) {
    const { error } = await supabase.from('room_members').delete().eq('id', existingId);
    if (error) throw new Error(error.message);
    return null;
  }
  const { data, error } = await supabase
    .from('room_members')
    .insert({ room_id: roomId, user_id: userId, role_in_room: roleInRoom })
    .select('id, room_id, user_id, role_in_room')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function dbUploadModule({ roomId, userId, title, file, fileType, totalPages = 1, notesText = null }) {
  const filePath = file ? `${roomId}/${crypto.randomUUID()}.${fileType}` : '';

  if (file) {
    const { error: uploadErr } = await supabase.storage.from('modules').upload(filePath, file, {
      upsert: false,
      contentType: file.type || undefined,
    });
    if (uploadErr) throw new Error(uploadErr.message);
  }

  const { data, error } = await supabase
    .from('modules')
    .insert({
      room_id: roomId,
      uploaded_by: userId,
      title: title.trim(),
      file_path: filePath,
      file_type: fileType,
      total_pages: Math.max(1, Number(totalPages) || 1),
      notes_text: file ? null : (notesText || ''),
    })
    .select('id, room_id, uploaded_by, title, file_path, file_type, total_pages, notes_text, created_at')
    .single();

  if (error) {
    if (file) await removeStoragePaths('modules', [filePath]);
    throw new Error(error.message);
  }
  return data;
}

export async function dbDeleteModule(moduleId, filePath) {
  const { error } = await supabase.from('modules').delete().eq('id', moduleId);
  if (error) throw new Error(error.message);
  await removeStoragePaths('modules', filePath ? [filePath] : []);
}

export async function dbDownloadModuleBlob(filePath) {
  const { data, error } = await supabase.storage.from('modules').download(filePath);
  if (error) throw new Error(error.message);
  return data;
}

export async function dbSaveReviewer({ moduleId, userId, title, items }) {
  const { error } = await supabase.from('reviewers').upsert(
    {
      module_id: moduleId,
      user_id: userId,
      title,
      content: items,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'module_id,user_id' }
  );
  if (error) throw new Error(error.message);
}

export async function dbCreateDeck({ moduleId, userId, title, isOfficial }) {
  const { data, error } = await supabase
    .from('decks')
    .insert({ module_id: moduleId, user_id: userId, title, is_official: isOfficial })
    .select('id, module_id, user_id, title, is_official, created_at')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function dbInsertCards(cards) {
  if (!cards.length) return [];
  const rows = cards.map((c) => ({
    deck_id: c.deck_id,
    front: c.front,
    back: c.back,
    page_number: c.page_number,
  }));
  const { data, error } = await supabase
    .from('cards')
    .insert(rows)
    .select('id, deck_id, front, back, page_number, created_at');
  if (error) throw new Error(error.message);
  return data;
}

export async function dbUpdateCard(cardId, updates) {
  const { error } = await supabase
    .from('cards')
    .update({
      front: updates.front,
      back: updates.back,
      page_number: updates.page_number,
      deck_id: updates.deck_id,
    })
    .eq('id', cardId);
  if (error) throw new Error(error.message);
}

export async function dbDeleteCard(cardId) {
  const { error } = await supabase.from('cards').delete().eq('id', cardId);
  if (error) throw new Error(error.message);
}

export async function dbUpsertCardProgress(userId, card) {
  const { error } = await supabase.from('card_progress').upsert(
    {
      user_id: userId,
      card_id: card.id,
      due_date: card.due_date,
      stability: card.stability,
      difficulty: card.difficulty,
      elapsed_days: card.elapsed_days,
      scheduled_days: card.scheduled_days,
      reps: card.reps,
      lapses: card.lapses,
      state: card.state,
      last_review: card.last_review,
    },
    { onConflict: 'user_id,card_id' }
  );
  if (error) throw new Error(error.message);
}

export async function dbCreateAssignment({ roomId, userId, title, instructions, dueAt, maxScore }) {
  const { data, error } = await supabase
    .from('assignments')
    .insert({
      room_id: roomId,
      created_by: userId,
      title: title.trim(),
      instructions: (instructions || '').trim(),
      due_at: dueAt,
      max_score: maxScore,
    })
    .select('id, room_id, created_by, title, instructions, due_at, max_score, created_at')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function dbUpdateAssignment(assignmentId, { title, instructions, dueAt, maxScore }) {
  const { data, error } = await supabase
    .from('assignments')
    .update({
      title: title.trim(),
      instructions: (instructions || '').trim(),
      due_at: dueAt,
      max_score: maxScore,
    })
    .eq('id', assignmentId)
    .select('id, room_id, created_by, title, instructions, due_at, max_score, created_at')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function dbDeleteAssignment(assignmentId, submissionPaths = []) {
  const { error } = await supabase.from('assignments').delete().eq('id', assignmentId);
  if (error) throw new Error(error.message);
  await removeStoragePaths('submissions', submissionPaths);
}

export async function dbSubmitAssignment({
  assignmentId,
  studentId,
  content,
  attachments,
  studentFeeling,
  submittedAt,
}) {
  const { data, error } = await supabase
    .from('assignment_submissions')
    .upsert(
      {
        assignment_id: assignmentId,
        student_id: studentId,
        content: (content || '').trim(),
        attachments: Array.isArray(attachments) ? attachments : [],
        student_feeling: studentFeeling || null,
        submitted_at: submittedAt,
      },
      { onConflict: 'assignment_id,student_id' }
    )
    .select('id, assignment_id, student_id, content, attachments, student_feeling, submitted_at, grade, remarks, graded_by, graded_at')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function dbUploadSubmissionFile({ roomId, assignmentId, studentId, file, ext }) {
  const filePath = `${roomId}/${assignmentId}/${studentId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('submissions').upload(filePath, file, {
    upsert: false,
    contentType: file.type || undefined,
  });
  if (error) throw new Error(error.message);
  return filePath;
}

export async function dbDownloadSubmissionBlob(filePath) {
  const { data, error } = await supabase.storage.from('submissions').download(filePath);
  if (error) throw new Error(error.message);
  return data;
}

export async function dbAddAssignmentComment({ assignmentId, studentId, authorId, authorRole, body }) {
  const { data, error } = await supabase
    .from('assignment_comments')
    .insert({
      assignment_id: assignmentId,
      student_id: studentId,
      author_id: authorId,
      author_role: authorRole,
      body: body.trim(),
    })
    .select('id, assignment_id, student_id, author_id, author_role, body, created_at')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function dbGradeSubmission({ assignmentId, studentId, grade, remarks, graderId }) {
  const cleanGrade = grade === null || grade === undefined ? null : String(grade).trim() || null;
  const { data, error } = await supabase
    .from('assignment_submissions')
    .upsert(
      {
        assignment_id: assignmentId,
        student_id: studentId,
        grade: cleanGrade,
        remarks: (remarks || '').trim(),
        graded_by: graderId,
        graded_at: cleanGrade ? new Date().toISOString() : null,
      },
      { onConflict: 'assignment_id,student_id' }
    )
    .select('id, assignment_id, student_id, content, attachments, student_feeling, submitted_at, grade, remarks, graded_by, graded_at')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function dbUpdateUserRole(userId, role) {
  const { data, error } = await supabase
    .from('profiles')
    .update({ role })
    .eq('id', userId)
    .select('id, email, full_name, role')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function dbUpdateProfileName(userId, fullName) {
  const { data, error } = await supabase
    .from('profiles')
    .update({ full_name: fullName.trim() })
    .eq('id', userId)
    .select('id, email, full_name, role')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function dbCreateAnnouncement({ roomId, authorId, authorName, authorRole, title, body, pinned }) {
  const { data, error } = await supabase
    .from('announcements')
    .insert({
      room_id: roomId || null,
      author_id: authorId,
      author_name: authorName,
      author_role: authorRole,
      title: title.trim(),
      body: body.trim(),
      pinned: Boolean(pinned),
    })
    .select('id, room_id, author_id, author_name, author_role, title, body, pinned, created_at')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function dbTogglePinAnnouncement(announcementId, pinned) {
  const { error } = await supabase
    .from('announcements')
    .update({ pinned: Boolean(pinned) })
    .eq('id', announcementId);
  if (error) throw new Error(error.message);
}

export async function dbDeleteAnnouncement(announcementId) {
  const { error } = await supabase.from('announcements').delete().eq('id', announcementId);
  if (error) throw new Error(error.message);
}

export async function dbMarkAnnouncementsRead(userId, announcementIds) {
  if (!userId || !announcementIds?.length) return;
  const rows = announcementIds.map((id) => ({ user_id: userId, announcement_id: id }));
  const { error } = await supabase
    .from('announcement_reads')
    .upsert(rows, { onConflict: 'user_id,announcement_id', ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

export async function dbSendRoomMessage({ roomId, authorId, authorName, authorRole, body }) {
  const { data, error } = await supabase
    .from('room_messages')
    .insert({
      room_id: roomId,
      author_id: authorId,
      author_name: authorName,
      author_role: authorRole,
      body: body.trim(),
    })
    .select('id, room_id, author_id, author_name, author_role, body, created_at')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function dbDeleteRoomMessage(messageId) {
  const { error } = await supabase.from('room_messages').delete().eq('id', messageId);
  if (error) throw new Error(error.message);
}
