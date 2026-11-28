import { AlertCircle, ArrowRight, Clock } from 'lucide-react';
import { getDueStatus } from '../../engine/assignmentUtils';

/**
 * Editorial paper-sheet urgency strip for unsubmitted assignments that are
 * overdue, due today, or due soon (within 48 hours). Renders nothing when clear.
 */
export function DueTodayBanner({ assignments, submissionByAssignmentId, roomMap, onSelectAssignment }) {
  const now = new Date();

  const urgentItems = assignments
    .map((assignment) => {
      const sub = submissionByAssignmentId.get(assignment.id);
      const hasSubmitted = Boolean(sub?.submitted_at || sub?.grade);
      if (hasSubmitted) return null;
      const status = getDueStatus(assignment.due_at, now);
      if (!status.urgent) return null;
      return { assignment, status };
    })
    .filter(Boolean)
    .sort((a, b) => (a.status.diffMs ?? Infinity) - (b.status.diffMs ?? Infinity));

  if (urgentItems.length === 0) return null;

  const dueTodayOrOverdueCount = urgentItems.filter(
    (item) => item.status.kind === 'due_today' || item.status.kind === 'overdue'
  ).length;
  const heading =
    dueTodayOrOverdueCount > 0
      ? `${dueTodayOrOverdueCount} assignment${dueTodayOrOverdueCount === 1 ? '' : 's'} due today or overdue`
      : `${urgentItems.length} assignment${urgentItems.length === 1 ? '' : 's'} due soon`;

  return (
    <section
      aria-label="Upcoming assignment deadlines"
      className="ap-sheet overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--miss-soft)]/55 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-[var(--miss)]" strokeWidth={2} />
          <h2 className="text-[0.94rem] font-semibold text-[var(--ink)]">{heading}</h2>
        </div>
        <span className="num text-[var(--miss)]">
          {urgentItems.length} pending
        </span>
      </div>

      <div className="divide-y divide-[var(--rule)]">
        {urgentItems.map(({ assignment, status }) => {
          const room = roomMap?.get(assignment.room_id);
          const isHighUrgency = status.kind === 'due_today' || status.kind === 'overdue';
          return (
            <div
              key={assignment.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {room && (
                    <span className="num rounded bg-[var(--navy)] px-1.5 py-0.5 text-[0.7rem] text-white">
                      {room.code}
                    </span>
                  )}
                  <span className="font-serif-doc text-[0.98rem] font-semibold text-[var(--ink)]">
                    {assignment.title}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[0.75rem] font-medium ${
                      isHighUrgency
                        ? 'bg-[var(--miss-soft)] text-[#8E2514]'
                        : 'bg-[var(--hl-soft)] text-[#6B5300]'
                    }`}
                  >
                    {status.kind === 'overdue' ? (
                      <AlertCircle className="h-3.5 w-3.5" />
                    ) : (
                      <Clock className="h-3.5 w-3.5" />
                    )}
                    {status.badge}
                  </span>
                  <span className="num text-[var(--mute)]">{status.detail}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectAssignment(assignment)}
                className="ap-btn-ghost py-1.5 text-[0.82rem]"
              >
                Open &amp; submit
                <ArrowRight className="h-3.5 w-3.5 text-[var(--navy)]" />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
