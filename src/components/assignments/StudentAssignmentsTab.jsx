import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  MessageSquareText,
  Paperclip,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  computeStudentAssignmentStats,
  formatGradeDisplay,
  getDueStatus,
  isLateSubmission,
} from '../../engine/assignmentUtils';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'urgent', label: 'Due today & soon' },
  { id: 'pending', label: 'Pending' },
  { id: 'graded', label: 'Graded' },
];

export function StudentAssignmentsTab({ assignments, roomMap, showRoomBadge = true }) {
  const { user, submissions, assignmentComments } = useApp();
  const [filter, setFilter] = useState('all');

  const { submissionByAssignmentId, commentCountByAssignment } = useMemo(() => {
    const subMap = new Map();
    for (const s of submissions) {
      if (s.student_id === user?.id) subMap.set(s.assignment_id, s);
    }
    const cMap = new Map();
    for (const c of assignmentComments) {
      if (c.student_id === user?.id) {
        cMap.set(c.assignment_id, (cMap.get(c.assignment_id) || 0) + 1);
      }
    }
    return { submissionByAssignmentId: subMap, commentCountByAssignment: cMap };
  }, [submissions, assignmentComments, user?.id]);

  const sortedAssignments = useMemo(
    () => [...assignments].sort((a, b) => new Date(a.due_at) - new Date(b.due_at)),
    [assignments]
  );

  const stats = useMemo(
    () => computeStudentAssignmentStats(sortedAssignments, submissionByAssignmentId),
    [sortedAssignments, submissionByAssignmentId]
  );

  const filtered = useMemo(() => {
    const now = new Date();
    return sortedAssignments.filter((a) => {
      const sub = submissionByAssignmentId.get(a.id);
      const hasSubmitted = Boolean(sub?.submitted_at);
      const isGraded = Boolean(sub?.grade);
      const due = getDueStatus(a.due_at, now);

      if (filter === 'urgent') return !hasSubmitted && !isGraded && due.urgent;
      if (filter === 'pending') return !hasSubmitted && !isGraded;
      if (filter === 'graded') return isGraded;
      return true;
    });
  }, [sortedAssignments, submissionByAssignmentId, filter]);

  return (
    <section className="ap-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[0.84rem] text-[var(--mute)]">
          <span>
            <span className="num font-medium text-[var(--ink)]">{stats.pending}</span> pending
          </span>
          {stats.dueToday + stats.overdue > 0 && (
            <span className="font-medium text-[var(--miss)]">
              <span className="num">{stats.dueToday + stats.overdue}</span> due today / overdue
            </span>
          )}
          <span>
            <span className="num font-medium text-[var(--ok)]">{stats.graded}</span> graded
          </span>
          {stats.averagePercent !== null && (
            <span>
              Average <span className="num font-medium text-[var(--navy)]">{stats.averagePercent}%</span>
            </span>
          )}
        </div>

        <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`shrink-0 rounded-[8px] px-3 py-1.5 text-[0.82rem] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--navy)] text-white'
                    : 'bg-[var(--ground)] text-[var(--mute)] hover:text-[var(--ink)]'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 text-center text-[0.9rem] text-[var(--mute)]">
          {sortedAssignments.length === 0
            ? 'No assignments posted yet.'
            : 'No assignments match this filter.'}
        </div>
      ) : (
        <div className="divide-y divide-[var(--rule)]">
          {filtered.map((assignment) => {
            const room = roomMap?.get(assignment.room_id);
            const sub = submissionByAssignmentId.get(assignment.id);
            const hasSubmitted = Boolean(sub?.submitted_at);
            const late = isLateSubmission(sub?.submitted_at, assignment.due_at);
            const gradeInfo = formatGradeDisplay(sub?.grade, assignment.max_score);
            const due = getDueStatus(assignment.due_at);
            const attachmentCount = Array.isArray(sub?.attachments) ? sub.attachments.length : 0;
            const commentCount = commentCountByAssignment.get(assignment.id) || 0;

            return (
              <article key={assignment.id} className="px-4 py-4 sm:px-6 sm:py-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {showRoomBadge && room && (
                        <span className="num rounded bg-[var(--navy)] px-2 py-0.5 text-[0.72rem] text-white">
                          {room.code}
                        </span>
                      )}
                      <Link
                        to={`/student/assignments/${assignment.id}`}
                        className="font-serif-doc text-[1.04rem] font-semibold text-[var(--ink)] hover:text-[var(--navy)] hover:underline"
                      >
                        {assignment.title}
                      </Link>

                      {!hasSubmitted && !gradeInfo && (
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
                      )}

                      {hasSubmitted && !gradeInfo && (
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[0.74rem] font-medium ${
                            late
                              ? 'bg-[var(--hl-soft)] text-[#6B5300]'
                              : 'bg-[var(--deck-soft)] text-[#155937]'
                          }`}
                        >
                          <FileCheck2 className="h-3.5 w-3.5" />
                          {late ? 'Turned in late · awaiting grade' : 'Turned in · awaiting grade'}
                        </span>
                      )}

                      {gradeInfo && (
                        <span className="inline-flex items-center gap-1 rounded bg-[var(--ok-soft)] px-2 py-0.5 text-[0.74rem] font-medium text-[var(--ok)]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Graded
                        </span>
                      )}
                    </div>

                    {assignment.instructions && (
                      <p className="mt-1.5 line-clamp-2 max-w-[68ch] text-[0.87rem] leading-relaxed text-[var(--mute)]">
                        {assignment.instructions}
                      </p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[0.8rem] text-[var(--mute)]">
                      <span>
                        Due <span className="num text-[var(--ink)]">{due.formatted}</span>
                      </span>
                      {!hasSubmitted && due.detail && (
                        <>
                          <span>·</span>
                          <span className="num">{due.detail}</span>
                        </>
                      )}
                      {attachmentCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Paperclip className="h-3.5 w-3.5" />
                            <span className="num text-[var(--ink)]">{attachmentCount}</span> file
                            {attachmentCount === 1 ? '' : 's'}
                          </span>
                        </>
                      )}
                      {commentCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <MessageSquareText className="h-3.5 w-3.5" />
                            <span className="num text-[var(--ink)]">{commentCount}</span> remark
                            {commentCount === 1 ? '' : 's'}
                          </span>
                        </>
                      )}
                    </div>

                    {sub?.remarks && (
                      <div className="mt-3 flex items-start gap-2.5 rounded-[9px] border border-[var(--rule)] bg-[#F7F9FC] px-3.5 py-2.5 text-[0.86rem]">
                        <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--navy)]" />
                        <div>
                          <div className="text-[0.76rem] font-semibold text-[var(--navy)]">
                            Professor remarks
                          </div>
                          <p className="mt-0.5 text-[var(--ink)]">{sub.remarks}</p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-2">
                    {gradeInfo && (
                      <div className="text-right">
                        <div className="num text-[1.12rem] font-semibold text-[var(--navy)]">
                          {gradeInfo.display}
                        </div>
                        {gradeInfo.percent !== null && (
                          <div className="num text-[0.74rem] text-[var(--ok)]">
                            {gradeInfo.percent}%
                          </div>
                        )}
                      </div>
                    )}

                    <Link
                      to={`/student/assignments/${assignment.id}`}
                      className={hasSubmitted || gradeInfo ? 'ap-btn-ghost' : 'ap-btn'}
                    >
                      {hasSubmitted || gradeInfo ? 'View work' : 'Open & submit'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
