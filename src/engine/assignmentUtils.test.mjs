import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStudentAssignmentStats,
  formatFileSize,
  formatGradeDisplay,
  getDueStatus,
  isLateSubmission,
  normalizeAttachmentUrl,
  toDateTimeLocalValue,
} from './assignmentUtils.js';

const NOW = new Date(2026, 10, 22, 14, 0, 0); // Nov 22, 2026 2:00 PM local

test('getDueStatus classifies overdue, due today, due tomorrow, and upcoming', () => {
  const past = new Date(2026, 10, 22, 11, 0, 0);
  assert.equal(getDueStatus(past, NOW).kind, 'overdue');
  assert.equal(getDueStatus(past, NOW).urgent, true);

  const tonight = new Date(2026, 10, 22, 23, 59, 0);
  const todayRes = getDueStatus(tonight, NOW);
  assert.equal(todayRes.kind, 'due_today');
  assert.equal(todayRes.badge, 'Due today');
  assert.equal(todayRes.urgent, true);

  const soonHours = new Date(2026, 10, 22, 16, 30, 0);
  const soonToday = getDueStatus(soonHours, NOW);
  assert.equal(soonToday.kind, 'due_today');
  assert.match(soonToday.detail, /left$/);

  const tomorrow = new Date(2026, 10, 23, 23, 59, 0);
  const tomorrowRes = getDueStatus(tomorrow, NOW);
  assert.equal(tomorrowRes.kind, 'due_soon');
  assert.equal(tomorrowRes.badge, 'Due tomorrow');
  assert.equal(tomorrowRes.urgent, true);

  const nextWeek = new Date(2026, 10, 29, 23, 59, 0);
  const upcoming = getDueStatus(nextWeek, NOW);
  assert.equal(upcoming.kind, 'upcoming');
  assert.equal(upcoming.urgent, false);
});

test('formatGradeDisplay handles 1-100, fractions, percentages, and custom marks', () => {
  assert.equal(formatGradeDisplay('', 100), null);
  assert.equal(formatGradeDisplay(null, 100), null);

  const num = formatGradeDisplay('94', 100);
  assert.equal(num.display, '94 / 100');
  assert.equal(num.percent, 94);

  const half = formatGradeDisplay('45', 50);
  assert.equal(half.display, '45 / 50');
  assert.equal(half.percent, 90);

  const frac = formatGradeDisplay('18/20', 100);
  assert.equal(frac.display, '18 / 20');
  assert.equal(frac.percent, 90);

  const letter = formatGradeDisplay('A+', 100);
  assert.equal(letter.display, 'A+');
  assert.equal(letter.percent, null);

  const gpa = formatGradeDisplay('1.25', null);
  assert.equal(gpa.display, '1.25');
  assert.equal(gpa.percent, null);
});

test('computeStudentAssignmentStats counts urgent pending and averages numeric grades', () => {
  const assignments = [
    { id: 'a1', due_at: new Date(2026, 10, 22, 23, 59, 0).toISOString(), max_score: 100 },
    { id: 'a2', due_at: new Date(2026, 10, 23, 18, 0, 0).toISOString(), max_score: 50 },
    { id: 'a3', due_at: new Date(2026, 10, 20, 12, 0, 0).toISOString(), max_score: 100 },
    { id: 'a4', due_at: new Date(2026, 10, 22, 20, 0, 0).toISOString(), max_score: null },
  ];
  const subMap = new Map([
    ['a2', { assignment_id: 'a2', content: 'Done', submitted_at: NOW.toISOString(), grade: '45' }],
    ['a3', { assignment_id: 'a3', content: 'Late', submitted_at: NOW.toISOString(), grade: '80' }],
    ['a4', { assignment_id: 'a4', content: 'Submitted', submitted_at: NOW.toISOString(), grade: 'Pass' }],
  ]);

  const stats = computeStudentAssignmentStats(assignments, subMap, NOW);
  assert.equal(stats.total, 4);
  assert.equal(stats.pending, 1);
  assert.equal(stats.dueToday, 1);
  assert.equal(stats.urgentCount, 1);
  assert.equal(stats.graded, 3);
  assert.equal(stats.averagePercent, 85);
});

test('toDateTimeLocalValue formats local YYYY-MM-DDTHH:MM', () => {
  assert.equal(toDateTimeLocalValue(NOW), '2026-11-22T14:00');
});

test('normalizeAttachmentUrl rejects unsafe schemes and normalizes https links', () => {
  assert.equal(normalizeAttachmentUrl('figma.com/file/abc'), 'https://figma.com/file/abc');
  assert.equal(normalizeAttachmentUrl('https://github.com/org/repo'), 'https://github.com/org/repo');
  assert.equal(normalizeAttachmentUrl('javascript:alert(1)'), null);
  assert.equal(normalizeAttachmentUrl('not a url'), null);
});

test('formatFileSize and isLateSubmission handle edge cases', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2 KB');
  assert.equal(formatFileSize(2.5 * 1024 * 1024), '2.5 MB');
  assert.equal(isLateSubmission('2026-11-23T00:05:00Z', '2026-11-22T23:59:00Z'), true);
  assert.equal(isLateSubmission('2026-11-22T23:00:00Z', '2026-11-22T23:59:00Z'), false);
});
