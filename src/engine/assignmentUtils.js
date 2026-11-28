/**
 * Deterministic assignment due-date and flexible grading helpers.
 * Uses Temporal + Intl.DurationFormat when natively available, with a
 * zero-dependency Date/Intl fallback for Safari and older runtimes.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const CLOSE_WINDOW_HOURS = 48;

const timeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
});

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function formatDurationCompact(totalMinutes) {
  const absMin = Math.max(1, Math.round(Math.abs(totalMinutes)));
  const days = Math.floor(absMin / 1440);
  const hours = Math.floor((absMin % 1440) / 60);
  const minutes = absMin % 60;

  const parts =
    days > 0
      ? { days, ...(hours > 0 ? { hours } : {}) }
      : hours > 0
      ? { hours, ...(minutes > 0 ? { minutes } : {}) }
      : { minutes };

  if (typeof Intl !== 'undefined' && typeof Intl.DurationFormat === 'function') {
    return new Intl.DurationFormat(undefined, { style: 'narrow' }).format(parts);
  }

  return Object.entries(parts)
    .map(([unit, val]) => `${val}${unit[0]}`)
    .join(' ');
}

function getDiffMinutes(dueDate, nowDate) {
  if (typeof globalThis.Temporal !== 'undefined') {
    try {
      const tz = globalThis.Temporal.Now.timeZoneId();
      const nowZdt = globalThis.Temporal.Instant.fromEpochMilliseconds(nowDate.getTime()).toZonedDateTimeISO(tz);
      const dueZdt = globalThis.Temporal.Instant.fromEpochMilliseconds(dueDate.getTime()).toZonedDateTimeISO(tz);
      const dur = nowZdt.until(dueZdt, { largestUnit: 'minute', smallestUnit: 'minute' });
      return dur.minutes;
    } catch {
      // Fall through to millisecond math
    }
  }
  return Math.round((dueDate.getTime() - nowDate.getTime()) / 60_000);
}

function isSameLocalDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function isNextLocalDay(due, now) {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return isSameLocalDay(due, tomorrow);
}

/**
 * Classifies an assignment deadline relative to `now`.
 * Returns:
 * - kind: 'overdue' | 'due_today' | 'due_soon' | 'upcoming' | 'none'
 * - urgent: true when overdue, due today, or due within 48 hours
 * - badge: short scannable status label
 * - detail: human-readable countdown or formatted timestamp
 */
export function getDueStatus(dueAt, nowInput = new Date()) {
  if (!dueAt) {
    return { kind: 'none', urgent: false, badge: 'No deadline', detail: '', formatted: 'No due date' };
  }

  const due = dueAt instanceof Date ? dueAt : new Date(dueAt);
  const now = nowInput instanceof Date ? nowInput : new Date(nowInput);
  if (Number.isNaN(due.getTime())) {
    return { kind: 'none', urgent: false, badge: 'Invalid date', detail: '', formatted: '' };
  }

  const diffMin = getDiffMinutes(due, now);
  const diffMs = due.getTime() - now.getTime();
  const formatted = dateTimeFormatter.format(due);

  if (diffMs < 0) {
    return {
      kind: 'overdue',
      urgent: true,
      badge: 'Overdue',
      detail: `${formatDurationCompact(diffMin)} ago`,
      formatted,
      diffMs,
    };
  }

  if (isSameLocalDay(due, now)) {
    const detail =
      diffMs <= 6 * HOUR_MS
        ? `${formatDurationCompact(diffMin)} left`
        : timeFormatter.format(due);
    return {
      kind: 'due_today',
      urgent: true,
      badge: 'Due today',
      detail,
      formatted,
      diffMs,
    };
  }

  if (diffMs <= CLOSE_WINDOW_HOURS * HOUR_MS || isNextLocalDay(due, now)) {
    const label = isNextLocalDay(due, now) ? 'Due tomorrow' : 'Due soon';
    const detail =
      diffMs <= DAY_MS
        ? `${formatDurationCompact(diffMin)} left`
        : timeFormatter.format(due);
    return {
      kind: 'due_soon',
      urgent: true,
      badge: label,
      detail,
      formatted,
      diffMs,
    };
  }

  return {
    kind: 'upcoming',
    urgent: false,
    badge: `Due ${formatted}`,
    detail: formatDurationCompact(diffMin),
    formatted,
    diffMs,
  };
}

/**
 * Formats any teacher-entered grade:
 * - Plain numbers (e.g. "94", "87.5") pair with maxScore ("94 / 100") and compute percentage.
 * - Fraction ("45/50") or percentage ("92%") compute percentage while displaying cleanly.
 * - Custom marks ("A+", "1.25", "Pass", "Satisfactory") display verbatim.
 */
export function formatGradeDisplay(grade, maxScore = 100) {
  if (grade === null || grade === undefined) return null;
  const raw = String(grade).trim();
  if (!raw) return null;

  const maxNum = Number(maxScore);
  const hasMax = Number.isFinite(maxNum) && maxNum > 0;

  if (/^-?\d+(\.\d+)?$/.test(raw)) {
    const val = Number(raw);
    const percent = hasMax ? Math.round((val / maxNum) * 1000) / 10 : null;
    return {
      raw,
      display: hasMax ? `${raw} / ${maxNum}` : raw,
      numeric: val,
      percent,
    };
  }

  const fracMatch = raw.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    const percent = den > 0 ? Math.round((num / den) * 1000) / 10 : null;
    return { raw, display: `${fracMatch[1]} / ${fracMatch[2]}`, numeric: num, percent };
  }

  const pctMatch = raw.match(/^(-?\d+(?:\.\d+)?)\s*%$/);
  if (pctMatch) {
    const val = Number(pctMatch[1]);
    return { raw, display: `${pctMatch[1]}%`, numeric: val, percent: val };
  }

  return { raw, display: raw, numeric: null, percent: null };
}

/**
 * Aggregates assignment & grade counts for a student across a list of assignments.
 */
export function computeStudentAssignmentStats(assignments, submissionByAssignmentId, now = new Date()) {
  let pending = 0;
  let dueToday = 0;
  let dueSoon = 0;
  let overdue = 0;
  let graded = 0;
  let percentSum = 0;
  let percentCount = 0;

  for (const a of assignments) {
    const sub = submissionByAssignmentId.get(a.id);
    const status = getDueStatus(a.due_at, now);
    const hasSubmitted = Boolean(sub?.submitted_at);
    const gradeInfo = formatGradeDisplay(sub?.grade, a.max_score);

    if (gradeInfo) {
      graded += 1;
      if (gradeInfo.percent !== null) {
        percentSum += gradeInfo.percent;
        percentCount += 1;
      }
    }

    if (!hasSubmitted && !gradeInfo) {
      pending += 1;
      if (status.kind === 'due_today') dueToday += 1;
      else if (status.kind === 'due_soon') dueSoon += 1;
      else if (status.kind === 'overdue') overdue += 1;
    }
  }

  return {
    total: assignments.length,
    pending,
    dueToday,
    dueSoon,
    overdue,
    urgentCount: dueToday + dueSoon + overdue,
    graded,
    averagePercent: percentCount > 0 ? Math.round((percentSum / percentCount) * 10) / 10 : null,
  };
}

/**
 * Formats a Date into local `YYYY-MM-DDTHH:MM` suitable for <input type="datetime-local">.
 */
export function toDateTimeLocalValue(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Quick preset deadlines (Today 11:59 PM, Tomorrow 11:59 PM, +7 days 11:59 PM).
 */
export function getPresetDueDate(daysFromToday = 0, now = new Date()) {
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysFromToday, 23, 59, 0, 0);
  return toDateTimeLocalValue(target);
}

export const SUBMISSION_MAX_BYTES = 15 * 1024 * 1024;
export const ALLOWED_SUBMISSION_EXTS = new Set([
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'docx',
  'pptx',
  'txt',
  'zip',
]);

export const STUDENT_FEELINGS = [
  { id: 'confident', label: 'Confident' },
  { id: 'tricky', label: 'Tricky' },
  { id: 'needs_review', label: 'Needs review' },
];

export function formatFileSize(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${Math.max(1, Math.round(num / 1024))} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Accepts only http:// or https:// URLs so link attachments cannot inject javascript: URIs.
 */
export function normalizeAttachmentUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname.includes('.')) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function isLateSubmission(submittedAt, dueAt) {
  if (!submittedAt || !dueAt) return false;
  return new Date(submittedAt).getTime() > new Date(dueAt).getTime();
}
