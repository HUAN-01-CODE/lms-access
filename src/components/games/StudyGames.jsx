import { useMemo, useState } from 'react';
import { ArrowUpRight, Check, Flame, RefreshCw, X } from 'lucide-react';
import { FSRSReviewer } from '../reviewer/FSRSReviewer';
import { evaluateBlurt } from '../../engine/keywordDiff';

function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const MODES = [
  { id: 'fsrs', label: 'Smart Review' },
  { id: 'mcq', label: 'Multiple Choice' },
  { id: 'match', label: 'Speed Match' },
  { id: 'blurt', label: 'Active Recall' },
  { id: 'tf', label: 'True / False' },
  { id: 'cram', label: 'Weak Spots' },
];

export function StudyGames({ cards, onRate, onJumpToPage }) {
  const [mode, setMode] = useState('fsrs');

  const weakestCards = useMemo(
    () =>
      [...cards]
        .sort((a, b) => (b.lapses || 0) - (a.lapses || 0) || (b.difficulty || 0) - (a.difficulty || 0))
        .slice(0, 6),
    [cards]
  );

  return (
    <main className="ap-page flex flex-col items-center gap-5">
      <div className="flex w-full justify-center">
        <div className="ap-tabs flex-wrap justify-center" role="tablist" aria-label="Practice modes">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className="ap-tab py-1.5 text-[0.86rem]"
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'fsrs' && (
        <FSRSReviewer cards={cards} onRate={onRate} onJumpToPage={onJumpToPage} />
      )}
      {mode === 'mcq' && <MCQGame cards={cards} onJumpToPage={onJumpToPage} />}
      {mode === 'match' && <MatchSprintGame cards={cards} />}
      {mode === 'blurt' && <BlurtGame cards={cards} onJumpToPage={onJumpToPage} />}
      {mode === 'tf' && <TrueFalseGame cards={cards} onJumpToPage={onJumpToPage} />}
      {mode === 'cram' && (
        <div className="w-full space-y-3">
          <div className="mx-auto flex w-full max-w-[820px] items-center justify-center gap-2 rounded-[9px] bg-[var(--hl-soft)] px-4 py-2 text-[0.84rem] text-[var(--ink)]">
            <Flame className="h-4 w-4 shrink-0 text-[var(--miss)]" />
            Weak Spots focuses on your hardest cards without changing your review schedule.
          </div>
          <FSRSReviewer
            cards={weakestCards}
            cramMode
            onRate={() => {}}
            onJumpToPage={onJumpToPage}
          />
        </div>
      )}
    </main>
  );
}

function MCQGame({ cards, onJumpToPage }) {
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState(null);
  const [score, setScore] = useState(0);

  const target = cards.length ? cards[idx % cards.length] : null;
  const options = useMemo(() => {
    if (!target || cards.length < 2) return [];
    const others = shuffleArray(cards.filter((c) => c.id !== target.id))
      .slice(0, 3)
      .map((c) => c.front);
    return shuffleArray([target.front, ...others]);
  }, [cards, target, idx]);

  if (cards.length < 2 || !target) {
    return <EmptyGame message="Add at least 2 flashcards to generate multiple-choice questions." />;
  }

  function choose(opt) {
    if (picked !== null) return;
    setPicked(opt);
    if (opt === target.front) setScore((s) => s + 1);
  }

  function next() {
    setPicked(null);
    setIdx((i) => (i + 1) % cards.length);
  }

  const missed = picked !== null && picked !== target.front;

  return (
    <section className="ap-sheet mx-auto flex min-h-[340px] w-full max-w-[820px] flex-col p-6 sm:p-8">
      <div className="mb-3 flex items-center justify-between text-[0.84rem] text-[var(--mute)]">
        <span>Match the definition to its term</span>
        <span className="num text-[var(--ink)]">Score {score}</span>
      </div>
      <p className="font-serif-doc text-[1.16rem] leading-relaxed text-[var(--ink)]">
        {target.back}
      </p>

      <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {options.map((opt) => {
          const isCorrect = opt === target.front;
          const isChosen = opt === picked;
          let cls = 'border-[var(--rule)] bg-white hover:border-[var(--navy)]';
          if (picked !== null) {
            if (isCorrect) cls = 'border-[#2E8B57] bg-[var(--ok-soft)] text-[#155937]';
            else if (isChosen) cls = 'border-[var(--miss)] bg-[var(--miss-soft)] text-[#8E2514]';
          }
          return (
            <button
              key={opt}
              type="button"
              onClick={() => choose(opt)}
              className={`rounded-[9px] border px-4 py-3 text-left text-[0.94rem] font-medium transition-colors ${cls}`}
            >
              {opt}
            </button>
          );
        })}
      </div>

      {picked !== null && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--rule)] pt-3">
          {missed ? (
            <button
              type="button"
              onClick={() => onJumpToPage(target.page_number)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--miss-soft)] px-3 py-1.5 text-[0.82rem] font-semibold text-[#8E2514] hover:bg-[#F5D2CA]"
            >
              Missed — Check Page {target.page_number}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[0.84rem] font-semibold text-[var(--ok)]">
              <Check className="h-4 w-4" />
              Correct!
            </span>
          )}
          <button type="button" onClick={next} className="ap-btn py-1.5 text-[0.84rem]">
            Next question
          </button>
        </div>
      )}
    </section>
  );
}

function MatchSprintGame({ cards }) {
  const [roundSeed, setRoundSeed] = useState(0);
  const subset = useMemo(() => shuffleArray(cards).slice(0, 6), [cards, roundSeed]);
  const [selectedTerm, setSelectedTerm] = useState(null);
  const [matchedIds, setMatchedIds] = useState([]);
  const [wrongPair, setWrongPair] = useState(null);

  const shuffledDefs = useMemo(() => shuffleArray(subset), [subset]);

  if (subset.length < 2) {
    return <EmptyGame message="Add at least 2 flashcards to play Speed Match." />;
  }

  const matchedSet = new Set(matchedIds);

  function pickDef(cardId) {
    if (!selectedTerm || matchedSet.has(cardId)) return;
    if (selectedTerm === cardId) {
      setMatchedIds((prev) => [...prev, cardId]);
      setSelectedTerm(null);
      setWrongPair(null);
    } else {
      setWrongPair(cardId);
      setTimeout(() => setWrongPair(null), 500);
    }
  }

  function reset() {
    setMatchedIds([]);
    setSelectedTerm(null);
    setWrongPair(null);
    setRoundSeed((s) => s + 1);
  }

  return (
    <section className="ap-sheet w-full p-5 sm:p-6">
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <span className="text-[0.88rem] text-[var(--mute)]">
          Pair each term with its definition ({matchedIds.length}/{subset.length} matched)
        </span>
        <button type="button" onClick={reset} className="ap-btn-ghost py-1.5 text-[0.84rem]">
          <RefreshCw className="h-3.5 w-3.5" />
          Restart
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        <div className="space-y-2">
          {subset.map((c) => {
            const done = matchedSet.has(c.id);
            const active = selectedTerm === c.id;
            return (
              <button
                key={c.id}
                type="button"
                disabled={done}
                onClick={() => setSelectedTerm(c.id)}
                className={`w-full rounded-[8px] border px-3.5 py-2.5 text-left text-[0.9rem] font-semibold leading-snug transition-colors ${
                  done
                    ? 'border-[#A7DFC3] bg-[var(--ok-soft)] text-[#155937]'
                    : active
                    ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                    : 'border-[var(--rule)] bg-white hover:border-[var(--navy)]'
                }`}
              >
                {c.front}
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          {shuffledDefs.map((c) => {
            const done = matchedSet.has(c.id);
            const isWrong = wrongPair === c.id;
            return (
              <button
                key={c.id}
                type="button"
                disabled={done}
                onClick={() => pickDef(c.id)}
                className={`w-full rounded-[8px] border px-3.5 py-2.5 text-left text-[0.86rem] leading-snug transition-colors ${
                  done
                    ? 'border-[#A7DFC3] bg-[var(--ok-soft)] text-[#155937]'
                    : isWrong
                    ? 'border-[var(--miss)] bg-[var(--miss-soft)] text-[#8E2514]'
                    : 'border-[var(--rule)] bg-[#FAFBFD] hover:border-[var(--navy)]'
                }`}
              >
                {c.back}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function BlurtGame({ cards, onJumpToPage }) {
  const [idx, setIdx] = useState(0);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState(null);

  if (!cards.length) return <EmptyGame message="Add flashcards to start Active Recall." />;
  const card = cards[idx % cards.length];

  function check(e) {
    e.preventDefault();
    setResult(evaluateBlurt(answer, card.back));
  }

  function next() {
    setAnswer('');
    setResult(null);
    setIdx((i) => (i + 1) % cards.length);
  }

  return (
    <section className="ap-sheet mx-auto flex min-h-[340px] w-full max-w-[820px] flex-col p-6 sm:p-8">
      <div>
        <div className="mb-1.5 text-[0.82rem] text-[var(--mute)]">
          Active Recall · Typo-tolerant keyword check
        </div>
        <h3 className="font-serif-doc text-[1.45rem] font-semibold text-[var(--ink)]">
          Explain: {card.front}
        </h3>
      </div>

      <form onSubmit={check} className="mt-4 space-y-3">
        <textarea
          rows={3}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="Write everything you remember from memory…"
          className="ap-input py-2.5 text-[0.94rem]"
        />
        <div className="flex justify-end gap-2">
          <button type="submit" className="ap-btn px-5 py-2 text-[0.88rem]">
            Score recall
          </button>
        </div>
      </form>

      {result && (
        <div className="mt-3.5 space-y-2 border-t border-[var(--rule)] pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[0.9rem] font-semibold text-[var(--ink)]">
              Keyword match: <span className="num">{result.score}%</span>
            </span>
            {result.score < 70 && (
              <button
                type="button"
                onClick={() => onJumpToPage(card.page_number)}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--miss-soft)] px-2.5 py-1 text-[0.8rem] font-semibold text-[#8E2514]"
              >
                Check Page {card.page_number}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <p className="text-[0.84rem] leading-snug text-[var(--mute)]">
            <strong className="text-[var(--ink)]">Reference:</strong> {card.back}
          </p>
          <div className="flex flex-wrap gap-1.5 text-[0.76rem]">
            {result.matched.map((w) => (
              <span key={w} className="rounded bg-[var(--ok-soft)] px-2 py-0.5 text-[#155937]">
                {w}
              </span>
            ))}
            {result.missing.map((w) => (
              <span key={w} className="rounded bg-[var(--miss-soft)] px-2 py-0.5 text-[#8E2514]">
                {w}
              </span>
            ))}
          </div>
          <button type="button" onClick={next} className="ap-btn-ghost py-1.5 text-[0.83rem]">
            Next term
          </button>
        </div>
      )}
    </section>
  );
}

function TrueFalseGame({ cards, onJumpToPage }) {
  const [idx, setIdx] = useState(0);
  const [streak, setStreak] = useState(0);
  const [verdict, setVerdict] = useState(null);

  const round = useMemo(() => {
    if (cards.length < 2) return null;
    const card = cards[idx % cards.length];
    const isActuallyTrue = Math.random() < 0.5;
    if (isActuallyTrue) {
      return { card, isActuallyTrue: true, shownDef: card.back };
    }
    const others = cards.filter((c) => c.id !== card.id);
    const distractor = others[Math.floor(Math.random() * others.length)] || cards[(idx + 1) % cards.length];
    return { card, isActuallyTrue: false, shownDef: distractor.back };
  }, [cards, idx]);

  if (!round) return <EmptyGame message="Add at least 2 cards for True / False Speedrun." />;

  const { card, isActuallyTrue, shownDef } = round;

  function answer(choice) {
    if (verdict) return;
    const correct = choice === isActuallyTrue;
    setVerdict({ correct });
    setStreak((s) => (correct ? s + 1 : 0));
  }

  function next() {
    setVerdict(null);
    setIdx((i) => i + 1);
  }

  return (
    <section className="ap-sheet mx-auto flex min-h-[340px] w-full max-w-[780px] flex-col justify-between p-6 sm:p-8">
      <div className="mb-3 flex items-center justify-between text-[0.84rem] text-[var(--mute)]">
        <span>True / False Speedrun</span>
        <span className="num text-[var(--ink)]">Streak {streak}</span>
      </div>
      <div className="my-4 text-center">
        <h3 className="font-serif-doc text-[1.52rem] font-semibold text-[var(--ink)]">
          {card.front}
        </h3>
        <p className="mx-auto mt-3 max-w-[54ch] text-[1.04rem] leading-relaxed text-[var(--mute)]">
          “{shownDef}”
        </p>
      </div>

      {!verdict ? (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => answer(true)}
            className="flex items-center justify-center gap-2 rounded-[9px] border border-[#A7DFC3] bg-[var(--ok-soft)] py-3 text-[0.95rem] font-semibold text-[#155937] hover:bg-[#CBEED9]"
          >
            <Check className="h-4 w-4" />
            True
          </button>
          <button
            type="button"
            onClick={() => answer(false)}
            className="flex items-center justify-center gap-2 rounded-[9px] border border-[#E7B5AC] bg-[var(--miss-soft)] py-3 text-[0.95rem] font-semibold text-[#8E2514] hover:bg-[#F5D2CA]"
          >
            <X className="h-4 w-4" />
            False
          </button>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--rule)] pt-3">
          {verdict.correct ? (
            <span className="font-semibold text-[var(--ok)]">Correct!</span>
          ) : (
            <button
              type="button"
              onClick={() => onJumpToPage(card.page_number)}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--miss-soft)] px-3 py-1.5 text-[0.82rem] font-semibold text-[#8E2514]"
            >
              Check Page {card.page_number}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button type="button" onClick={next} className="ap-btn py-1.5 text-[0.84rem]">
            Next
          </button>
        </div>
      )}
    </section>
  );
}

function EmptyGame({ message }) {
  return (
    <div className="ap-sheet mx-auto w-full max-w-[820px] p-8 text-center text-[0.94rem] text-[var(--mute)]">
      {message}
    </div>
  );
}
