import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  MessageSquareText,
  Paperclip,
  Send,
  Undo2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppShell } from '../../components/common/AppShell';
import { PomodoroTimer } from '../../components/common/PomodoroTimer';
import {
  STUDENT_FEELINGS,
  formatFileSize,
  formatGradeDisplay,
  getDueStatus,
  isLateSubmission,
  normalizeAttachmentUrl,
} from '../../engine/assignmentUtils';

function AttachmentIcon({ att }) {
  if (att.kind === 'link') return <Link2 className="h-4 w-4 shrink-0 text-[var(--navy)]" />;
  if (att.mime_type?.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(att.name || '')) {
    return <ImageIcon className="h-4 w-4 shrink-0 text-[var(--navy)]" />;
  }
  return <FileText className="h-4 w-4 shrink-0 text-[var(--navy)]" />;
}

export function StudentAssignmentView() {
  const { assignmentId } = useParams();
  const navigate = useNavigate();
  const {
    user,
    users,
    rooms,
    assignments,
    submissions,
    assignmentComments,
    uploadSubmissionAttachment,
    openSubmissionAttachment,
    submitAssignment,
    addAssignmentComment,
  } = useApp();

  const assignment = assignments.find((a) => a.id === assignmentId) || null;
  const room = assignment ? rooms.find((r) => r.id === assignment.room_id) : null;
  const submission = useMemo(
    () =>
      assignment
        ? submissions.find((s) => s.assignment_id === assignment.id && s.student_id === user?.id) || null
        : null,
    [assignment, submissions, user?.id]
  );

  const [attachments, setAttachments] = useState([]);
  const [note, setNote] = useState('');
  const [feeling, setFeeling] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  const fileInputRef = useRef(null);
  const loadedAsgnRef = useRef('');

  useEffect(() => {
    if (!assignment?.id || loadedAsgnRef.current === assignment.id) return;
    loadedAsgnRef.current = assignment.id;
    setAttachments(Array.isArray(submission?.attachments) ? submission.attachments : []);
    setNote(submission?.content || '');
    setFeeling(submission?.student_feeling || '');
  }, [assignment?.id, submission]);

  const userNameMap = useMemo(() => new Map(users.map((u) => [u.id, u.full_name])), [users]);

  const comments = useMemo(
    () =>
      assignment
        ? assignmentComments.filter(
            (c) => c.assignment_id === assignment.id && c.student_id === user?.id
          )
        : [],
    [assignment, assignmentComments, user?.id]
  );

  if (!assignment) {
    return (
      <AppShell
        header={
          <div className="flex items-center gap-2.5">
            <Link
              to="/student?tab=assignments"
              aria-label="Back to assignments"
              className="grid h-8 w-8 place-items-center rounded-lg text-[var(--mute)] hover:bg-[var(--ground-2)] hover:text-[var(--ink)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <h1 className="text-[1.04rem] font-semibold text-[var(--ink)]">Assignment</h1>
          </div>
        }
      >
        <main className="mx-auto max-w-[760px] px-4 py-12">
          <div className="ap-card p-8 text-center text-[0.92rem] text-[var(--mute)]">
            Assignment not found.{' '}
            <Link to="/student?tab=assignments" className="font-semibold text-[var(--navy)] hover:underline">
              Back to Assignments
            </Link>
          </div>
        </main>
      </AppShell>
    );
  }

  const due = getDueStatus(assignment.due_at);
  const isTurnedIn = Boolean(submission?.submitted_at);
  const turnedInLate = isLateSubmission(submission?.submitted_at, assignment.due_at);
  const gradeInfo = formatGradeDisplay(submission?.grade, assignment.max_score);

  async function persistDraft(nextAttachments, nextFeeling = feeling) {
    await submitAssignment({
      assignmentId: assignment.id,
      content: note,
      attachments: nextAttachments,
      studentFeeling: nextFeeling || null,
      turnedIn: null,
    });
  }

  async function handleFiles(fileList) {
    if (!fileList?.length || isTurnedIn) return;
    setError('');
    setUploading(true);
    const added = [];
    try {
      for (const file of Array.from(fileList)) {
        const res = await uploadSubmissionAttachment({
          roomId: assignment.room_id,
          assignmentId: assignment.id,
          file,
        });
        if (res?.error) {
          setError(res.error);
          continue;
        }
        if (res?.attachment) added.push(res.attachment);
      }
      if (added.length) {
        const next = [...attachments, ...added];
        setAttachments(next);
        await persistDraft(next);
        setNotice(`Attached ${added.length} file${added.length === 1 ? '' : 's'}.`);
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleAddLink(e) {
    e.preventDefault();
    setError('');
    const normalized = normalizeAttachmentUrl(linkUrl);
    if (!normalized) {
      setError('Enter a valid http:// or https:// URL (e.g. https://figma.com/...).');
      return;
    }
    const label = linkLabel.trim() || new URL(normalized).hostname.replace(/^www\./, '');
    const next = [
      ...attachments,
      {
        id: `lnk-${Date.now()}`,
        kind: 'link',
        name: label,
        url: normalized,
      },
    ];
    setAttachments(next);
    await persistDraft(next);
    setLinkUrl('');
    setLinkLabel('');
    setLinkOpen(false);
    setNotice(`Attached link "${label}".`);
  }

  async function handleRemoveAttachment(attId) {
    if (isTurnedIn) return;
    const next = attachments.filter((a) => a.id !== attId);
    setAttachments(next);
    await persistDraft(next);
  }

  async function handleSelectFeeling(nextId) {
    const val = feeling === nextId ? '' : nextId;
    setFeeling(val);
    await submitAssignment({
      assignmentId: assignment.id,
      content: note,
      attachments,
      studentFeeling: val || null,
      turnedIn: null,
    });
  }

  async function handleTurnIn() {
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const res = await submitAssignment({
        assignmentId: assignment.id,
        content: note,
        attachments,
        studentFeeling: feeling || null,
        turnedIn: true,
      });
      if (res?.error) {
        setError(res.error);
        return;
      }
      setNotice(due.kind === 'overdue' ? 'Turned in late.' : 'Assignment turned in.');
    } finally {
      setSaving(false);
    }
  }

  async function handleUndoTurnIn() {
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const res = await submitAssignment({
        assignmentId: assignment.id,
        content: note,
        attachments,
        studentFeeling: feeling || null,
        turnedIn: false,
      });
      if (res?.error) {
        setError(res.error);
        return;
      }
      setNotice('Turn-in undone. You can now edit files or notes and turn in again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSendComment(e) {
    e?.preventDefault?.();
    if (!commentText.trim()) return;
    setSendingComment(true);
    try {
      const res = await addAssignmentComment({
        assignmentId: assignment.id,
        studentId: user?.id,
        body: commentText,
      });
      if (res?.error) {
        setError(res.error);
        return;
      }
      setCommentText('');
    } finally {
      setSendingComment(false);
    }
  }

  const header = (
    <>
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={() => navigate(room ? `/student/rooms/${room.id}?tab=assignments` : '/student?tab=assignments')}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[0.86rem] font-medium text-[var(--mute)] transition-colors hover:bg-[var(--ground-2)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        {room && (
          <span className="num rounded bg-[var(--navy)] px-2 py-0.5 text-[0.72rem] text-white">
            {room.code}
          </span>
        )}
        <span className="truncate text-[0.9rem] font-medium text-[var(--mute)]">
          {room?.name || 'Assignment'}
        </span>
      </div>

      <div className="flex-1" />

      <div className="flex flex-wrap items-center gap-2.5">
        <PomodoroTimer />

        {isTurnedIn ? (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.78rem] font-medium ${
              turnedInLate
                ? 'bg-[var(--hl-soft)] text-[#6B5300]'
                : 'bg-[var(--deck-soft)] text-[#155937]'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {turnedInLate ? 'Turned in late' : 'Turned in'}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[0.8rem] text-[var(--mute)]">
            <Clock className="h-3.5 w-3.5" />
            Not turned in
          </span>
        )}

        {isTurnedIn ? (
          <button
            type="button"
            disabled={saving}
            onClick={handleUndoTurnIn}
            className="ap-btn-ghost"
          >
            <Undo2 className="h-4 w-4" />
            {saving ? 'Updating…' : 'Undo turn in'}
          </button>
        ) : (
          <button
            type="button"
            disabled={saving || uploading}
            onClick={handleTurnIn}
            className="ap-btn"
          >
            <Send className="h-4 w-4" />
            {saving ? 'Turning in…' : due.kind === 'overdue' ? 'Turn in late' : 'Turn in'}
          </button>
        )}
      </div>
    </>
  );

  return (
    <AppShell header={header}>
      <main className="ap-page space-y-5">
        {notice && (
          <div role="status" className="rounded-[9px] bg-[var(--deck-soft)] px-4 py-2.5 text-[0.86rem] text-[#155937]">
            {notice}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[9px] bg-[var(--miss-soft)] px-4 py-2.5 text-[0.86rem] text-[#8E2514]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--miss)]" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* Left Column: Assignment Prompt + My Work */}
          <section className="ap-sheet space-y-6 p-5 sm:p-7">
            <div className="border-b border-[var(--rule)] pb-5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[0.75rem] font-medium ${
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
                <span className="num text-[var(--mute)]">Due {due.formatted}</span>
              </div>

              <h1 className="font-serif-doc mt-2.5 text-[1.45rem] font-semibold leading-snug text-[var(--ink)]">
                {assignment.title}
              </h1>

              {assignment.instructions && (
                <div className="mt-3">
                  <div className="text-[0.8rem] font-semibold text-[var(--mute)]">Instructions</div>
                  <p className="mt-1 max-w-[68ch] whitespace-pre-wrap text-[0.93rem] leading-relaxed text-[var(--ink)]">
                    {assignment.instructions}
                  </p>
                </div>
              )}
            </div>

            {/* My Work: Files, Links & Optional Note */}
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[0.96rem] font-semibold text-[var(--ink)]">My work</h2>
                <span className="num text-[var(--mute)]">
                  {attachments.length} attachment{attachments.length === 1 ? '' : 's'}
                </span>
              </div>

              {attachments.length > 0 && (
                <ul className="space-y-2">
                  {attachments.map((att) => (
                    <li
                      key={att.id}
                      className="flex items-center justify-between gap-3 rounded-[9px] border border-[var(--rule)] bg-[#FAFBFD] px-3.5 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => openSubmissionAttachment(att)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left hover:text-[var(--navy)]"
                      >
                        <AttachmentIcon att={att} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[0.88rem] font-medium text-[var(--ink)]">
                            {att.name}
                          </span>
                          <span className="num block text-[0.72rem] text-[var(--mute)]">
                            {att.kind === 'link' ? att.url : formatFileSize(att.size)}
                          </span>
                        </span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--mute)]" />
                      </button>

                      {!isTurnedIn && (
                        <button
                          type="button"
                          onClick={() => handleRemoveAttachment(att.id)}
                          aria-label={`Remove ${att.name}`}
                          className="grid h-7 w-7 shrink-0 place-items-center rounded text-[var(--mute)] transition-colors hover:bg-[var(--miss-soft)] hover:text-[var(--miss)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {!isTurnedIn ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    handleFiles(e.dataTransfer.files);
                  }}
                  className={`rounded-[10px] border border-dashed p-4 transition-colors ${
                    dragging
                      ? 'border-[var(--navy)] bg-[#F0F4FA]'
                      : 'border-[var(--rule)] bg-[#FAFBFD]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.pptx,.txt,.zip"
                    onChange={(e) => handleFiles(e.target.files)}
                    className="hidden"
                  />

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="ap-btn-ghost py-1.5 text-[0.84rem]"
                    >
                      <Paperclip className="h-4 w-4 text-[var(--navy)]" />
                      {uploading ? 'Attaching…' : 'Attach file'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLinkOpen((o) => !o)}
                      className="ap-btn-ghost py-1.5 text-[0.84rem]"
                    >
                      <Link2 className="h-4 w-4 text-[var(--navy)]" />
                      Add link
                    </button>
                    <span className="text-[0.78rem] text-[var(--mute)]">
                      or drop files here (PDF, images, DOCX, PPTX, ZIP · max 15 MB)
                    </span>
                  </div>

                  {linkOpen && (
                    <form
                      onSubmit={handleAddLink}
                      className="mt-3 grid grid-cols-1 gap-2 border-t border-[var(--rule)] pt-3 sm:grid-cols-[1fr_160px_auto]"
                    >
                      <input
                        type="text"
                        inputMode="url"
                        required
                        value={linkUrl}
                        onChange={(e) => setLinkUrl(e.target.value)}
                        placeholder="figma.com/file/... or https://..."
                        aria-label="Link URL"
                        className="ap-input py-1.5 text-[0.84rem]"
                      />
                      <input
                        type="text"
                        value={linkLabel}
                        onChange={(e) => setLinkLabel(e.target.value)}
                        placeholder="Label (optional)"
                        aria-label="Link label"
                        className="ap-input py-1.5 text-[0.84rem]"
                      />
                      <button type="submit" className="ap-btn py-1.5 text-[0.82rem]">
                        Attach
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <p className="text-[0.8rem] text-[var(--mute)]">
                  Turned in{' '}
                  <span className="num text-[var(--ink)]">
                    {new Date(submission.submitted_at).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                  . Click <strong className="text-[var(--ink)]">Undo turn in</strong> above to change
                  files or notes.
                </p>
              )}

              <div>
                <label
                  htmlFor="submission-note"
                  className="mb-1 block text-[0.83rem] font-medium text-[var(--mute)]"
                >
                  Written response or summary (optional if files attached)
                </label>
                {isTurnedIn ? (
                  note ? (
                    <div className="whitespace-pre-wrap rounded-[9px] border border-[var(--rule)] bg-[#F7F9FC] px-3.5 py-2.5 text-[0.88rem] text-[var(--ink)]">
                      {note}
                    </div>
                  ) : (
                    <p className="text-[0.82rem] text-[var(--mute)]">No written note included.</p>
                  )
                ) : (
                  <textarea
                    id="submission-note"
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Add a brief explanation of your work or direct text answer…"
                    className="ap-input text-[0.88rem]"
                  />
                )}
              </div>
            </div>
          </section>

          {/* Right Column: Points/Grade + Feeling Tag + Private Remarks Chat */}
          <aside className="space-y-4">
            <section className="ap-card p-5">
              <div className="text-[0.8rem] font-semibold text-[var(--mute)]">
                {gradeInfo ? 'Grade' : 'Points'}
              </div>
              {gradeInfo ? (
                <div className="mt-1.5">
                  <div className="flex items-baseline gap-2">
                    <span className="num text-[1.45rem] font-semibold text-[var(--navy)]">
                      {gradeInfo.display}
                    </span>
                    {gradeInfo.percent !== null && (
                      <span className="num text-[0.84rem] font-medium text-[var(--ok)]">
                        {gradeInfo.percent}%
                      </span>
                    )}
                  </div>
                  {submission?.remarks && (
                    <div className="mt-3 rounded-[9px] border border-[var(--rule)] bg-[#F7F9FC] px-3.5 py-2.5 text-[0.84rem]">
                      <div className="text-[0.74rem] font-semibold text-[var(--navy)]">
                        Official grading remarks
                      </div>
                      <p className="mt-0.5 text-[var(--ink)]">{submission.remarks}</p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-[0.94rem] font-medium text-[var(--ink)]">
                  {assignment.max_score
                    ? `${assignment.max_score} points possible`
                    : 'Custom grading scale'}
                </p>
              )}
            </section>

            {/* Student Reflection + Private Remarks Chat */}
            <section className="ap-card overflow-hidden">
              <div className="border-b border-[var(--rule)] px-5 py-3.5">
                <div className="flex items-center gap-2 text-[0.9rem] font-semibold text-[var(--ink)]">
                  <MessageSquareText className="h-4 w-4 text-[var(--navy)]" />
                  <span>Remarks &amp; reflection</span>
                </div>
                <p className="mt-0.5 text-[0.78rem] text-[var(--mute)]">
                  Private thread with your professor about how this went.
                </p>

                <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="How did this assignment feel?">
                  {STUDENT_FEELINGS.map((f) => {
                    const active = feeling === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleSelectFeeling(f.id)}
                        className={`rounded-full border px-2.5 py-0.5 text-[0.75rem] font-medium transition-colors ${
                          active
                            ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                            : 'border-[var(--rule)] bg-white text-[var(--mute)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="max-h-[260px] space-y-2.5 overflow-y-auto px-4 py-3.5">
                {comments.length === 0 ? (
                  <p className="py-3 text-center text-[0.8rem] text-[var(--mute)]">
                    Share how you felt about the assignment or ask a question here.
                  </p>
                ) : (
                  comments.map((c) => {
                    const isMe = c.author_id === user?.id;
                    const authorLabel = isMe
                      ? 'You'
                      : userNameMap.get(c.author_id) || (c.author_role === 'teacher' ? 'Professor' : 'Student');
                    return (
                      <div
                        key={c.id}
                        className={`rounded-[9px] px-3 py-2 text-[0.83rem] ${
                          isMe
                            ? 'ml-4 bg-[#EEF3FB] text-[var(--ink)]'
                            : 'mr-4 border border-[var(--rule)] bg-[#FAFBFD] text-[var(--ink)]'
                        }`}
                      >
                        <div className="mb-0.5 flex items-center justify-between gap-2 text-[0.72rem] text-[var(--mute)]">
                          <span className="font-semibold text-[var(--navy)]">{authorLabel}</span>
                          <span className="num">
                            {new Date(c.created_at).toLocaleTimeString(undefined, {
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap leading-snug">{c.body}</p>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSendComment}
                className="flex items-center gap-1.5 border-t border-[var(--rule)] p-3"
              >
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Write a remark to your professor…"
                  aria-label="Private remark to professor"
                  className="ap-input min-w-0 flex-1 py-1.5 text-[0.84rem]"
                />
                <button
                  type="submit"
                  disabled={sendingComment || !commentText.trim()}
                  aria-label="Send remark"
                  className="ap-btn shrink-0 px-3 py-1.5 text-[0.82rem]"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </section>
          </aside>
        </div>
      </main>
    </AppShell>
  );
}
