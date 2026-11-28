import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, RotateCcw, RotateCw } from 'lucide-react';
import { FSRS_RATINGS, getRatingPreviews, isCardDue } from '../../engine/fsrsScheduler';
import { Tooltip } from '../common/Tooltip';

export function FSRSReviewer({ cards, onRate, onJumpToPage, cramMode = false }) {
  const [practiceAhead, setPracticeAhead] = useState(false);
  const [queueIds, setQueueIds] = useState([]);
  const [revealed, setRevealed] = useState(false);
  const [completed, setCompleted] = useState(0);

  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const dueCards = useMemo(() => cards.filter((c) => isCardDue(c)), [cards]);

  // Rebuild queue when card set, mode, or practiceAhead changes
  const deckSignature = useMemo(() => cards.map((c) => c.id).join('|'), [cards]);
  useEffect(() => {
    const initial = cramMode || practiceAhead ? cards : cards.filter((c) => isCardDue(c));
    setQueueIds(initial.map((c) => c.id));
    setRevealed(false);
  }, [deckSignature, cramMode, practiceAhead]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentId = queueIds[0] || null;
  const card = currentId ? cardById.get(currentId) || null : null;
  const previews = useMemo(() => (card ? getRatingPreviews(card) : {}), [card]);

  const handleRate = useCallback(
    (ratingValue) => {
      if (!card) return;
      onRate(card.id, ratingValue);
      setRevealed(false);
      if (ratingValue === 1) {
        // Rated "Again" — re-queue at back of current session until recalled
        setQueueIds((prev) => (prev.length <= 1 ? prev : [...prev.slice(1), prev[0]]));
      } else {
        setCompleted((n) => n + 1);
        setQueueIds((prev) => prev.slice(1));
      }
    },
    [card, onRate]
  );

  useEffect(() => {
    if (!card) return;
    function onKeyDown(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        return;
      }
      if (document.querySelector('dialog[open]')) return;

      if (!revealed && (e.code === 'Space' || e.key === ' ')) {
        e.preventDefault();
        setRevealed(true);
        return;
      }
      if (revealed && e.key >= '1' && e.key <= '4') {
        const rating = FSRS_RATINGS[Number(e.key) - 1];
        if (rating) {
          e.preventDefault();
          handleRate(rating.value);
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [card, revealed, handleRate]);

  if (!cards.length) {
    return (
      <div className="ap-sheet mx-auto w-full max-w-[820px] p-8 text-center text-[0.94rem] text-[var(--mute)]">
        No flashcards in this module yet. Add cards from the Reader or Cards tab first.
      </div>
    );
  }

  if (!card) {
    return (
      <div className="ap-sheet mx-auto w-full max-w-[820px] space-y-3 p-8 text-center">
        <CheckCircle2 className="mx-auto h-8 w-8 text-[var(--ok)]" />
        <h3 className="text-[1.12rem] font-semibold text-[var(--ink)]">
          {completed > 0 ? 'Session complete' : 'All due cards reviewed'}
        </h3>
        <p className="mx-auto max-w-[46ch] text-[0.9rem] text-[var(--mute)]">
          {dueCards.length === 0
            ? `None of your ${cards.length} flashcards are due right now. Practice ahead anytime without losing your progress.`
            : `You reviewed ${completed} card${completed === 1 ? '' : 's'} in this session.`}
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => {
              setPracticeAhead(true);
              setQueueIds(cards.map((c) => c.id));
              setRevealed(false);
            }}
            className="ap-btn-ghost"
          >
            <RotateCcw className="h-4 w-4 text-[var(--navy)]" />
            Practice all {cards.length} cards
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[820px] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[0.86rem] text-[var(--mute)]">
        <span>
          Remaining <span className="num text-[var(--ink)]">{queueIds.length}</span>
          {!cramMode && !practiceAhead && (
            <>
              {' '}
              due of <span className="num text-[var(--ink)]">{cards.length}</span>
            </>
          )}
        </span>
        <span className="hidden text-[0.8rem] sm:inline">
          <kbd className="num rounded border border-[var(--rule)] bg-white px-1.5 py-0.5 text-[0.72rem] text-[var(--ink)]">
            Space
          </kbd>{' '}
          reveal ·{' '}
          <kbd className="num rounded border border-[var(--rule)] bg-white px-1.5 py-0.5 text-[0.72rem] text-[var(--ink)]">
            1–4
          </kbd>{' '}
          rate
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="h-4 w-4 text-[var(--ok)]" />
          Reviewed: <span className="num text-[var(--ink)]">{completed}</span>
        </span>
      </div>

      <article className="ap-sheet flex min-h-[360px] flex-col justify-between p-6 sm:min-h-[410px] sm:p-9">
        <div className="flex items-center justify-between text-[0.82rem] text-[var(--mute)]">
          <span className="flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[var(--deck)]" />
            <Tooltip content="Estimated days before this card fades from memory">
              <span tabIndex={0} className="cursor-help underline decoration-dotted underline-offset-2">
                Memory · Stability <span className="num">{card.stability}</span>
              </span>
            </Tooltip>
            <span>·</span>
            <Tooltip content="Times you missed this card (rated Again)">
              <span tabIndex={0} className="cursor-help underline decoration-dotted underline-offset-2">
                Lapses <span className="num">{card.lapses}</span>
              </span>
            </Tooltip>
          </span>
          <button
            type="button"
            onClick={() => onJumpToPage(card.page_number)}
            className="num inline-flex items-center gap-0.5 text-[var(--navy)] hover:underline"
          >
            Check Page {card.page_number}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="my-6 text-center">
          <h3 className="font-serif-doc text-[1.68rem] font-semibold leading-tight tracking-[-0.015em] text-[var(--ink)] sm:text-[2.05rem]">
            {card.front}
          </h3>
          {revealed ? (
            <p className="font-serif-doc mx-auto mt-5 max-w-[56ch] border-t border-[var(--rule)] pt-5 text-[1.06rem] leading-relaxed text-[var(--ink)] sm:text-[1.14rem]">
              {card.back}
            </p>
          ) : (
            <p className="mt-3.5 text-[0.94rem] text-[var(--mute)]">
              Recall the definition before revealing.
            </p>
          )}
        </div>

        {!revealed ? (
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="ap-btn mx-auto px-7 py-2.5 text-[0.94rem]"
          >
            <RotateCw className="h-4 w-4" />
            Show answer
            <span className="num hidden rounded bg-white/15 px-1.5 py-0.5 text-[0.72rem] sm:inline">
              Space
            </span>
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {FSRS_RATINGS.map((r, idx) => {
              const toneClass =
                r.tone === 'miss'
                  ? 'border-[#E7B5AC] bg-[var(--miss-soft)] text-[#8E2514] hover:bg-[#F7D4CC]'
                  : r.tone === 'ok'
                  ? 'border-[#A7DFC3] bg-[var(--ok-soft)] text-[#155937] hover:bg-[#CDEEDB]'
                  : r.tone === 'navy'
                  ? 'border-[var(--navy)] bg-[var(--navy)] text-white hover:bg-[var(--navy-2)]'
                  : 'border-[var(--rule)] bg-white text-[var(--ink)] hover:bg-[var(--ground)]';
              return (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => handleRate(r.value)}
                  className={`flex flex-col items-center rounded-[9px] border px-3 py-2.5 text-center transition-colors ${toneClass}`}
                >
                  <span className="inline-flex items-center gap-1.5 text-[0.92rem] font-semibold">
                    <span className="num text-[0.72rem] opacity-65">{idx + 1}</span>
                    {r.label}
                  </span>
                  <span className="num text-[0.74rem] opacity-80">{previews[r.value]}</span>
                </button>
              );
            })}
          </div>
        )}
      </article>
    </div>
  );
}
