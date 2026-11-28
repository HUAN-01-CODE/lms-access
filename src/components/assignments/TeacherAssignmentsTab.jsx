import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  MessageSquareText,
  Pencil,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { Tooltip } from '../common/Tooltip';
import {
  STUDENT_FEELINGS,
  formatFileSize,
  formatGradeDisplay,
  getDueStatus,
  getPresetDueDate,
  isLateSubmission,
  toDateTimeLocalValue,
} from '../../engine/assignmentUtils';

const FEELING_LABEL = new Map(STUDENT_FEELINGS.map((f) => [f.id, f.label]));

function GradeRow({
  assignment,
  student,
  submission,
  comments,
  userMap,
  onSave,
  onOpenAttachment,
  onSendComment,
}) {
  const [grade, setGrade] = useState(submission?.grade ?? '');
  const [remarks, setRemarks] = useState(submission?.remarks ?? '');
  const [saving, setSaving] = useState(false);
  const [savedLabel, setSavedLabel] = useState('');
  const [error, setError] = useState('');
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const gradePreview = formatGradeDisplay(grade, assignment.max_score);
  const isDirty =
    grade.trim() !== (submission?.grade ?? '') ||
    remarks.trim() !== (submission?.remarks ?? '');
  const attachments = Array.isArray(submission?.attachments) ? submission.attachments : [];
  const late = isLateSubmission(submission?.submitted_at, assignment.due_at);
  const feelingLabel = submission?.student_feeling
    ? FEELING_LABEL.get(submission.student_feeling)
    : '';

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSavedLabel('');
    setSaving(true);
    try {
      const res = await onSave({
        assignmentId: assignment.id,
        studentId: student.id,
        grade,
        remarks,
      });
      if (res?.error) {
        setError(res.error);
        return;
      }
      setSavedLabel(grade.trim() ? 'Grade saved' : 'Cleared');
    } finally {
      setSaving(false);
    }
  }

  async function handleReplySubmit(e) {
    e.preventDefault();
    if (!replyText.trim()) return;
    setSendingReply(true);
    try {
      const res = await onSendComment({
        assignmentId: assignment.id,
        studentId: student.id,
        body: replyText,
      });
      if (!res?.error) setReplyText('');
    } finally {
      setSendingReply(false);
    }
  }

  return (
    <div className="px-4 py-4 sm:px-6 sm:py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[0.94rem] font-semibold text-[var(--ink)]">
            {student.full_name}
          </span>
          <span className="text-[0.8rem] text-[var(--mute)]">{student.email}</span>
          {feelingLabel && (
            <span className="rounded-full bg-[var(--ground)] px-2 py-0.5 text-[0.72rem] font-medium text-[var(--ink)]">
              Felt: {feelingLabel}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-[0.78rem]">
          {submission?.submitted_at ? (
            <span
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium ${
                late
                  ? 'bg-[var(--hl-soft)] text-[#6B5300]'
                  : 'bg-[var(--deck-soft)] text-[#155937]'
              }`}
            >
              <Check className="h-3 w-3" />
              {late ? 'Turned in late' : 'Turned in'}{' '}
              {new Date(submission.submitted_at).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </span>
          ) : (
            <span className="rounded bg-[var(--ground)] px-2 py-0.5 text-[var(--mute)]">
              Not turned in
            </span>
          )}
          {submission?.grade && (
            <span className="num rounded bg-[var(--navy)] px-2 py-0.5 text-white">
              {formatGradeDisplay(submission.grade, assignment.max_score)?.display}
            </span>
          )}
        </div>
      </div>

      {attachments.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {attachments.map((att) => {
            const isImg =
              att.mime_type?.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(att.name || '');
            return (
              <button
                key={att.id}
                type="button"
                onClick={() => onOpenAttachment(att)}
                className="inline-flex max-w-full items-center gap-1.5 rounded-[8px] border border-[var(--rule)] bg-white px-2.5 py-1.5 text-[0.8rem] font-medium text-[var(--ink)] transition-colors hover:border-[var(--navy)] hover:text-[var(--navy)]"
              >
                {att.kind === 'link' ? (
                  <Link2 className="h-3.5 w-3.5 shrink-0 text-[var(--navy)]" />
                ) : isImg ? (
                  <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[var(--navy)]" />
                ) : (
                  <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--navy)]" />
                )}
                <span className="truncate">{att.name}</span>
                {att.size ? (
                  <span className="num text-[0.7rem] text-[var(--mute)]">
                    {formatFileSize(att.size)}
                  </span>
                ) : null}
                <ExternalLink className="h-3 w-3 shrink-0 text-[var(--mute)]" />
              </button>
            );
          })}
        </div>
      )}

      {submission?.content && (
        <div className="mt-2.5 rounded-[8px] border border-[var(--rule)] bg-[#F7F9FC] px-3.5 py-2.5 text-[0.86rem] leading-relaxed text-[var(--ink)] whitespace-pre-wrap">
          {submission.content}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-[175px_1fr_auto] sm:items-end"
      >
        <div>
          <label
            htmlFor={`grade-${assignment.id}-${student.id}`}
            className="mb-1 block text-[0.78rem] font-medium text-[var(--mute)]"
          >
            Grade{assignment.max_score ? ` (out of ${assignment.max_score} or custom)` : ' (any scale)'}
          </label>
          <input
            id={`grade-${assignment.id}-${student.id}`}
            name="grade"
            type="text"
            inputMode="decimal"
            value={grade}
            onChange={(e) => {
              setGrade(e.target.value);
              setSavedLabel('');
            }}
            placeholder={assignment.max_score ? `0–${assignment.max_score}, A+, Pass` : '95, 1.25, A+'}
            className="ap-input py-2 text-[0.88rem]"
          />
        </div>

        <div>
          <label
            htmlFor={`remarks-${assignment.id}-${student.id}`}
            className="mb-1 block text-[0.78rem] font-medium text-[var(--mute)]"
          >
            Official grading remarks
          </label>
          <input
            id={`remarks-${assignment.id}-${student.id}`}
            name="remarks"
            type="text"
            value={remarks}
            onChange={(e) => {
              setRemarks(e.target.value);
              setSavedLabel('');
            }}
            placeholder="Clear explanation, check question 3…"
            className="ap-input py-2 text-[0.88rem]"
          />
        </div>

        <button
          type="submit"
          disabled={saving || !isDirty}
          className="ap-btn py-2 text-[0.84rem]"
        >
          {saving ? 'Saving…' : 'Save grade'}
        </button>
      </form>

      {(error || savedLabel || gradePreview?.percent !== null) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[0.78rem]">
          {error && (
            <span role="alert" className="text-[var(--miss)]">
              {error}
            </span>
          )}
          {savedLabel && (
            <span role="status" className="font-medium text-[var(--ok)]">
              {savedLabel}
            </span>
          )}
          {gradePreview?.percent !== null && gradePreview?.percent !== undefined && (
            <span className="num text-[var(--mute)]">
              Interpreted: {gradePreview.display} ({gradePreview.percent}%)
            </span>
          )}
        </div>
      )}

      {/* Private Student-Teacher Remarks Thread */}
      <div className="mt-3 rounded-[9px] border border-[var(--rule)] bg-white p-3">
        <div className="mb-2 flex items-center gap-1.5 text-[0.76rem] font-semibold text-[var(--mute)]">
          <MessageSquareText className="h-3.5 w-3.5 text-[var(--navy)]" />
          <span>Remarks chat ({comments.length})</span>
        </div>

        {comments.length > 0 && (
          <div className="mb-2 max-h-[150px] space-y-1.5 overflow-y-auto">
            {comments.map((c) => {
              const isStudent = c.author_role === 'student';
              const author = userMap.get(c.author_id) || (isStudent ? student.full_name : 'Instructor');
              return (
                <div
                  key={c.id}
                  className={`rounded-[7px] px-2.5 py-1.5 text-[0.8rem] ${
                    isStudent ? 'bg-[#F3F6FB]' : 'bg-[#FAFBFD] border border-[var(--rule)]'
                  }`}
                >
                  <span className="font-semibold text-[var(--navy)]">{author}: </span>
                  <span className="text-[var(--ink)]">{c.body}</span>
                </div>
              );
            })}
          </div>
        )}

        <form onSubmit={handleReplySubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder={`Reply to ${student.full_name}…`}
            aria-label={`Reply to ${student.full_name}`}
            className="ap-input min-w-0 flex-1 py-2 text-[0.84rem]"
          />
          <button
            type="submit"
            disabled={sendingReply || !replyText.trim()}
            aria-label="Send reply"
            className="ap-btn-ghost shrink-0 px-3 py-2 text-[0.82rem]"
          >
            <Send className="h-3.5 w-3.5 text-[var(--navy)]" />
          </button>
        </form>
      </div>
    </div>
  );
}

export function TeacherAssignmentsTab({
  activeRoom,
  myRooms,
  createOpen,
  onCloseCreate,
  onOpenCreate,
  onNotice,
}) {
  const {
    users,
    memberships,
    assignments,
    submissions,
    assignmentComments,
    createAssignment,
    updateAssignment,
    deleteAssignment,
    gradeSubmission,
    openSubmissionAttachment,
    addAssignmentComment,
  } = useApp();

  const [expandedId, setExpandedId] = useState('');
  const [editingAssignment, setEditingAssignment] = useState(null);
  const [roomId, setRoomId] = useState(activeRoom?.id || myRooms[0]?.id || '');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueAt, setDueAt] = useState(() => getPresetDueDate(0));
  const [maxScore, setMaxScore] = useState('100');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const modalOpen = Boolean(createOpen || editingAssignment);

  useEffect(() => {
    if (createOpen && !editingAssignment && activeRoom?.id) {
      setRoomId(activeRoom.id);
    }
  }, [createOpen, editingAssignment, activeRoom?.id]);

  function openEditModal(assignment) {
    setEditingAssignment(assignment);
    setRoomId(assignment.room_id);
    setTitle(assignment.title || '');
    setInstructions(assignment.instructions || '');
    setDueAt(toDateTimeLocalValue(assignment.due_at));
    setMaxScore(assignment.max_score === null || assignment.max_score === undefined ? '' : String(assignment.max_score));
    setFormError('');
  }

  function closeModal() {
    setFormError('');
    setEditingAssignment(null);
    onCloseCreate();
  }

  const roomAssignments = useMemo(
    () =>
      assignments
        .filter((a) => a.room_id === activeRoom?.id)
        .sort((a, b) => new Date(a.due_at) - new Date(b.due_at)),
    [assignments, activeRoom?.id]
  );

  // Build O(n) lookups for submissions, comments, user profiles, and student roster
  const { submissionsByAssignment, commentsByPair, roomStudents, userMap } = useMemo(() => {
    const uMap = new Map(users.map((u) => [u.id, u]));
    const byAssignment = new Map();
    for (const s of submissions) {
      let map = byAssignment.get(s.assignment_id);
      if (!map) {
        map = new Map();
        byAssignment.set(s.assignment_id, map);
      }
      map.set(s.student_id, s);
    }

    const cMap = new Map();
    for (const c of assignmentComments) {
      const key = `${c.assignment_id}:${c.student_id}`;
      const list = cMap.get(key) || [];
      list.push(c);
      cMap.set(key, list);
    }

    const enrolledStudentIds = new Set(
      memberships
        .filter((m) => m.room_id === activeRoom?.id && m.role_in_room === 'student')
        .map((m) => m.user_id)
    );

    const allStudents = users.filter((u) => u.role === 'student');
    // Fallback to all student accounts when a room has no explicit memberships yet (preview mode)
    const roster =
      enrolledStudentIds.size > 0
        ? users.filter((u) => enrolledStudentIds.has(u.id))
        : allStudents;

    return {
      submissionsByAssignment: byAssignment,
      commentsByPair: cMap,
      roomStudents: roster,
      userMap: uMap,
    };
  }, [submissions, assignmentComments, memberships, users, activeRoom?.id]);

  async function handleSaveAssignment(e) {
    e.preventDefault();
    const targetRoomId = roomId || activeRoom?.id || myRooms[0]?.id;
    if (!editingAssignment && !targetRoomId) {
      setFormError('Select a course room first.');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      const res = editingAssignment
        ? await updateAssignment(editingAssignment.id, {
            title,
            instructions,
            dueAt,
            maxScore: maxScore.trim(),
          })
        : await createAssignment({
            roomId: targetRoomId,
            title,
            instructions,
            dueAt,
            maxScore: maxScore.trim(),
          });
      if (res?.error) {
        setFormError(res.error);
        return;
      }
      onNotice?.(
        editingAssignment
          ? `Updated assignment "${res.assignment?.title || title.trim()}".`
          : `Published assignment "${res.assignment.title}". Students can now view and submit.`
      );
      setTitle('');
      setInstructions('');
      setMaxScore('100');
      setDueAt(getPresetDueDate(0));
      if (!editingAssignment && res.assignment?.id) setExpandedId(res.assignment.id);
      closeModal();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(assignment) {
    const res = await deleteAssignment(assignment.id);
    if (res?.error) {
      onNotice?.(`Could not delete assignment: ${res.error}`);
      return;
    }
    if (expandedId === assignment.id) setExpandedId('');
    onNotice?.(`Removed assignment "${assignment.title}".`);
  }

  return (
    <>
      <section className="ap-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] px-4 py-4 sm:px-6">
          <div>
            <h2 className="text-[1rem] font-semibold text-[var(--ink)]">
              {activeRoom ? `${activeRoom.code} — Assignments & Grades` : 'No assigned rooms yet'}
            </h2>
            <p className="text-[0.84rem] text-[var(--mute)]">
              Create assignments for students and record grades (1–100 or custom marks) with remarks.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="num text-[var(--mute)]">
              {roomAssignments.length} assignment{roomAssignments.length === 1 ? '' : 's'}
            </span>
            {activeRoom && (
              <button
                type="button"
                onClick={() => {
                  setRoomId(activeRoom.id);
                  onOpenCreate();
                }}
                className="ap-btn py-1.5 text-[0.84rem]"
              >
                <Plus className="h-4 w-4" />
                New assignment
              </button>
            )}
          </div>
        </div>

        {roomAssignments.length === 0 ? (
          <div className="p-8 text-center text-[0.88rem] text-[var(--mute)]">
            No assignments posted in this room yet. Click{' '}
            <strong className="text-[var(--ink)]">New assignment</strong> to publish one to students.
          </div>
        ) : (
          <div className="divide-y divide-[var(--rule)]">
            {roomAssignments.map((assignment) => {
              const due = getDueStatus(assignment.due_at);
              const subMap = submissionsByAssignment.get(assignment.id) || new Map();
              const submittedCount = [...subMap.values()].filter((s) => s.submitted_at).length;
              const gradedCount = [...subMap.values()].filter((s) => s.grade).length;
              const isOpen = expandedId === assignment.id;

              // Include roster + any student who submitted even if not in current roster
              const studentList = [...roomStudents];
              const rosterIds = new Set(studentList.map((s) => s.id));
              for (const sub of subMap.values()) {
                if (!rosterIds.has(sub.student_id)) {
                  const found = userMap.get(sub.student_id);
                  if (found) studentList.push(found);
                }
              }

              return (
                <div key={assignment.id}>
                  <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif-doc text-[1.02rem] font-semibold text-[var(--ink)]">
                          {assignment.title}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[0.74rem] font-medium ${
                            due.kind === 'overdue' || due.kind === 'due_today'
                              ? 'bg-[var(--miss-soft)] text-[#8E2514]'
                              : due.kind === 'due_soon'
                              ? 'bg-[var(--hl-soft)] text-[#6B5300]'
                              : 'bg-[var(--ground)] text-[var(--mute)]'
                          }`}
                        >
                          {due.kind === 'overdue' ? (
                            <AlertCircle className="h-3.5 w-3.5" />
                          ) : (
                            <Clock className="h-3.5 w-3.5" />
                          )}
                          {due.badge}
                        </span>
                        <span className="num rounded bg-[var(--ground)] px-1.5 py-0.5 text-[0.72rem] text-[var(--mute)]">
                          {assignment.max_score ? `Max ${assignment.max_score}` : 'Custom scale'}
                        </span>
                      </div>
                      {assignment.instructions && (
                        <p className="mt-1 line-clamp-2 max-w-[68ch] text-[0.85rem] text-[var(--mute)]">
                          {assignment.instructions}
                        </p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[0.8rem] text-[var(--mute)]">
                        <span>
                          Due <span className="num text-[var(--ink)]">{due.formatted}</span>
                        </span>
                        <span>·</span>
                        <span>
                          <span className="num text-[var(--ink)]">{submittedCount}</span> submitted
                        </span>
                        <span>·</span>
                        <span>
                          <span className="num text-[var(--ink)]">
                            {gradedCount}/{Math.max(studentList.length, gradedCount)}
                          </span>{' '}
                          graded
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setExpandedId(isOpen ? '' : assignment.id)}
                        className="ap-btn-ghost"
                      >
                        <ClipboardCheck className="h-4 w-4 text-[var(--navy)]" />
                        {isOpen ? 'Hide grading' : 'Grade work'}
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <Tooltip content={`Edit ${assignment.title}`}>
                        <button
                          type="button"
                          onClick={() => openEditModal(assignment)}
                          aria-label={`Edit ${assignment.title}`}
                          className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--rule)] text-[var(--mute)] transition-colors hover:border-[var(--navy)] hover:text-[var(--navy)]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      </Tooltip>
                      <Tooltip content={`Delete ${assignment.title}`}>
                        <button
                          type="button"
                          onClick={() => handleDelete(assignment)}
                          aria-label={`Delete ${assignment.title}`}
                          className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--rule)] text-[var(--mute)] transition-colors hover:border-[#E7B5AC] hover:bg-[var(--miss-soft)] hover:text-[var(--miss)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </Tooltip>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="border-t border-[var(--rule)] bg-[#FAFBFD]">
                      <div className="flex items-center justify-between border-b border-[var(--rule)] px-6 py-2.5 text-[0.8rem] text-[var(--mute)]">
                        <span className="font-medium text-[var(--ink)]">
                          Student submissions &amp; grade sheet
                        </span>
                        <span className="num">
                          {studentList.length} student{studentList.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      {studentList.length === 0 ? (
                        <div className="px-6 py-5 text-[0.85rem] text-[var(--mute)]">
                          No students enrolled in this room yet. Ask an Admin to enroll students.
                        </div>
                      ) : (
                        <div className="divide-y divide-[var(--rule)]">
                          {studentList.map((student) => (
                            <GradeRow
                              key={`${assignment.id}-${student.id}`}
                              assignment={assignment}
                              student={student}
                              submission={subMap.get(student.id)}
                              comments={commentsByPair.get(`${assignment.id}:${student.id}`) || []}
                              userMap={userMap}
                              onSave={gradeSubmission}
                              onOpenAttachment={openSubmissionAttachment}
                              onSendComment={addAssignmentComment}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={editingAssignment ? 'Edit assignment' : 'Create assignment'}
        subtitle={
          editingAssignment
            ? 'Adjust the title, deadline, score scale, or instructions without losing student submissions.'
            : 'Students in the course room immediately see the assignment and due-today reminders.'
        }
      >
        <form onSubmit={handleSaveAssignment} className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[9px] bg-[var(--miss-soft)] px-3.5 py-2.5 text-[0.84rem] text-[#8E2514]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--miss)]" />
              <span>{formError}</span>
            </div>
          )}

          {!editingAssignment && (
            <div>
              <label htmlFor="asgn-room" className="mb-1 block text-[0.85rem] font-medium">
                Course room
              </label>
              <select
                id="asgn-room"
                name="roomId"
                value={roomId || activeRoom?.id || ''}
                onChange={(e) => setRoomId(e.target.value)}
                className="ap-input"
                required
              >
                {myRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} — {r.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="asgn-title" className="mb-1 block text-[0.85rem] font-medium">
              Assignment title
            </label>
            <input
              id="asgn-title"
              name="title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Problem Set 3: Page Replacement Policies"
              className="ap-input"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px]">
            <div>
              <label htmlFor="asgn-due" className="mb-1 block text-[0.85rem] font-medium">
                Due date &amp; time
              </label>
              <input
                id="asgn-due"
                name="dueAt"
                type="datetime-local"
                required
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                className="ap-input"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {[
                  { label: 'Today 11:59 PM', days: 0 },
                  { label: 'Tomorrow', days: 1 },
                  { label: '+7 days', days: 7 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setDueAt(getPresetDueDate(preset.days))}
                    className="rounded border border-[var(--rule)] bg-[#F7F9FC] px-2 py-0.5 text-[0.75rem] text-[var(--mute)] transition-colors hover:border-[var(--navy)] hover:text-[var(--ink)]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="asgn-max" className="mb-1 block text-[0.85rem] font-medium">
                Max score
              </label>
              <input
                id="asgn-max"
                name="maxScore"
                type="text"
                inputMode="decimal"
                aria-describedby="asgn-max-hint"
                value={maxScore}
                onChange={(e) => setMaxScore(e.target.value)}
                placeholder="100"
                className="ap-input"
              />
              <p id="asgn-max-hint" className="mt-1 text-[0.74rem] text-[var(--mute)]">
                1–100 default, or blank for custom marks
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="asgn-instructions" className="mb-1 block text-[0.85rem] font-medium">
              Instructions
            </label>
            <textarea
              id="asgn-instructions"
              name="instructions"
              rows={4}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Explain what students should write, calculate, or link here."
              className="ap-input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={closeModal} className="ap-btn-ghost">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="ap-btn">
              {!editingAssignment && <Plus className="h-4 w-4" />}
              {submitting
                ? 'Saving…'
                : editingAssignment
                ? 'Save changes'
                : 'Publish assignment'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
