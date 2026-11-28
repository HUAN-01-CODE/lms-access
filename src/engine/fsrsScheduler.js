import { createEmptyCard, fsrs, Rating } from 'ts-fsrs';

const scheduler = fsrs();

export const FSRS_RATINGS = [
  { value: Rating.Again, label: 'Again', tone: 'miss' },
  { value: Rating.Hard, label: 'Hard', tone: 'neutral' },
  { value: Rating.Good, label: 'Good', tone: 'navy' },
  { value: Rating.Easy, label: 'Easy', tone: 'ok' },
];

function toFsrsCard(card) {
  const empty = createEmptyCard();
  if (!card || !card.reps) return empty;
  return {
    ...empty,
    due: card.due_date ? new Date(card.due_date) : new Date(),
    stability: Number(card.stability) || 0,
    difficulty: Number(card.difficulty) || 0,
    elapsed_days: Number(card.elapsed_days) || 0,
    scheduled_days: Number(card.scheduled_days) || 0,
    reps: Number(card.reps) || 0,
    lapses: Number(card.lapses) || 0,
    state: Number(card.state) || 0,
    last_review: card.last_review ? new Date(card.last_review) : undefined,
  };
}

export function formatInterval(dueDate, now = new Date()) {
  const diffMs = Math.max(0, dueDate.getTime() - now.getTime());
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.round(hrs / 24);
  return `${days}d`;
}

/**
 * Checks whether a flashcard is currently due for spaced-repetition review against wall-clock time.
 */
export function isCardDue(card, now = new Date()) {
  if (!card) return false;
  if (!card.due_date || Number(card.state || 0) === 0) return true;
  const due = new Date(card.due_date);
  if (Number.isNaN(due.getTime())) return true;
  return due <= now;
}

/**
 * Recomputes a card's human-readable due_label from due_date so stored state never goes stale across days.
 */
export function refreshCardDueLabel(card, now = new Date()) {
  if (!card) return card;
  if (isCardDue(card, now)) {
    return card.due_label === 'Due now' ? card : { ...card, due_label: 'Due now' };
  }
  const nextLabel = `In ${formatInterval(new Date(card.due_date), now)}`;
  return card.due_label === nextLabel ? card : { ...card, due_label: nextLabel };
}

/**
 * Returns real ts-fsrs next-interval labels for all 4 ratings on a given card.
 */
export function getRatingPreviews(card, now = new Date()) {
  const outcomes = scheduler.repeat(toFsrsCard(card), now);
  return {
    [Rating.Again]: formatInterval(outcomes[Rating.Again].card.due, now),
    [Rating.Hard]: formatInterval(outcomes[Rating.Hard].card.due, now),
    [Rating.Good]: formatInterval(outcomes[Rating.Good].card.due, now),
    [Rating.Easy]: formatInterval(outcomes[Rating.Easy].card.due, now),
  };
}

/**
 * Applies ts-fsrs scheduling and returns updated card progress fields.
 */
export function scheduleFsrsCard(card, ratingValue, now = new Date()) {
  const outcomes = scheduler.repeat(toFsrsCard(card), now);
  const next = outcomes[ratingValue]?.card;
  if (!next) return card;

  const isImmediate = next.due <= now;
  return {
    ...card,
    due_date: next.due.toISOString(),
    stability: Number(next.stability.toFixed(2)),
    difficulty: Number(next.difficulty.toFixed(2)),
    elapsed_days: next.elapsed_days,
    scheduled_days: next.scheduled_days,
    reps: next.reps,
    lapses: next.lapses,
    state: next.state,
    last_review: now.toISOString(),
    due_label: isImmediate ? 'Due now' : `In ${formatInterval(next.due, now)}`,
  };
}
