import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Layers,
  ListPlus,
  Maximize2,
  Minimize2,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import { Tooltip } from '../common/Tooltip';

const READER_PREFS_KEY = 'access_plus_reader_prefs_v1';

const DEFAULT_READER_PREFS = {
  size: 'md', // 'sm' | 'md' | 'lg' | 'xl'
  spacing: 'normal', // 'tight' | 'normal' | 'relaxed'
  font: 'serif', // 'serif' | 'sans' | 'wide'
  paper: 'paper', // 'paper' | 'sepia' | 'sage' | 'night'
  wideColumn: false,
};

const SIZE_OPTIONS = ['sm', 'md', 'lg', 'xl'];
const SIZE_MAP = { sm: '0.92rem', md: '1rem', lg: '1.14rem', xl: '1.28rem' };
const SPACING_MAP = { tight: 1.55, normal: 1.72, relaxed: 1.96 };
const PAPER_OPTIONS = [
  { id: 'paper', label: 'White', swatch: '#FFFFFF', border: '#D5DBE5' },
  { id: 'sepia', label: 'Sepia', swatch: '#F8F1E3', border: '#D8C7AB' },
  { id: 'sage', label: 'Sage', swatch: '#ECF3EE', border: '#BFD6C7' },
  { id: 'night', label: 'Night', swatch: '#161F30', border: '#354563' },
];

function loadReaderPrefs() {
  try {
    const raw = localStorage.getItem(READER_PREFS_KEY);
    if (!raw) return DEFAULT_READER_PREFS;
    const parsed = JSON.parse(raw);
    return {
      size: SIZE_MAP[parsed?.size] ? parsed.size : 'md',
      spacing: SPACING_MAP[parsed?.spacing] ? parsed.spacing : 'normal',
      font: ['serif', 'sans', 'wide'].includes(parsed?.font) ? parsed.font : 'serif',
      paper: PAPER_OPTIONS.some((p) => p.id === parsed?.paper) ? parsed.paper : 'paper',
      wideColumn: Boolean(parsed?.wideColumn),
    };
  } catch {
    return DEFAULT_READER_PREFS;
  }
}

/**
 * Splits a paragraph string around matching anchor phrases so each
 * reviewer bullet (.ap-hl) or flashcard (.ap-dk) is highlighted inline
 * and linked to its margin card via data-note-id.
 */
function renderHighlightedText(text, annotations) {
  if (!annotations.length) return text;

  const ranges = [];
  const lower = text.toLowerCase();

  for (const ann of annotations) {
    const needle = (ann.anchor || '').trim();
    if (!needle || needle.length < 3) continue;
    const idx = lower.indexOf(needle.toLowerCase());
    if (idx === -1) continue;
    const end = idx + needle.length;
    const overlaps = ranges.some((r) => !(end <= r.start || idx >= r.end));
    if (!overlaps) {
      ranges.push({ start: idx, end, ann });
    }
  }

  if (!ranges.length) return text;
  ranges.sort((a, b) => a.start - b.start);

  const parts = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) {
      parts.push(text.slice(cursor, r.start));
    }
    const cls = r.ann.kind === 'card' ? 'ap-dk' : 'ap-hl';
    parts.push(
      <span key={r.ann.id} className={cls} data-note-id={r.ann.id}>
        {text.slice(r.start, r.end)}
      </span>
    );
    cursor = r.end;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

export function UnifiedReader({
  module,
  currentPageIndex,
  onChangePage,
  pageReviewerItems,
  pageCards,
  glossary,
  onPruneReviewer,
  onDeleteCard,
  onAddToDeck,
  onAddToReviewer,
  onOpenPrint,
  focusMode = false,
  onToggleFocus,
  focusTimer = null,
}) {
  const deskRef = useRef(null);
  const sheetRef = useRef(null);
  const marginRef = useRef(null);
  const [threads, setThreads] = useState([]);
  const [noteTops, setNoteTops] = useState({});
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 1140 : false
  );
  const [selectionPop, setSelectionPop] = useState(null);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [readerPrefs, setReaderPrefs] = useState(() => loadReaderPrefs());

  useEffect(() => {
    try {
      localStorage.setItem(READER_PREFS_KEY, JSON.stringify(readerPrefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [readerPrefs]);

  const pages = module.pages || [];
  const pagePos = Math.max(
    0,
    pages.findIndex((p) => p.index === currentPageIndex)
  );
  const page = pages[pagePos] || pages[0];

  const marginNotes = useMemo(() => {
    const cardNotes = pageCards.map((c) => ({
      id: c.id,
      kind: 'card',
      label: `Card · ${c.front}`,
      title: c.front,
      body: c.back,
      anchor: c.anchor || c.front,
    }));
    const revNotes = pageReviewerItems.map((r) => ({
      id: r.id,
      kind: 'reviewer',
      label: r.label || 'Reviewer · Key point',
      title: '',
      body: r.text,
      anchor: r.anchor || r.text.slice(0, 48),
    }));
    return [...cardNotes, ...revNotes];
  }, [pageCards, pageReviewerItems]);

  const computeThreads = useCallback(() => {
    const narrow = window.innerWidth <= 1140;
    setIsNarrow(narrow);
    if (focusMode || narrow || !deskRef.current || !marginRef.current) {
      setThreads([]);
      setNoteTops({});
      return;
    }

    const deskRect = deskRef.current.getBoundingClientRect();
    const marginRect = marginRef.current.getBoundingClientRect();
    const nextTops = {};
    let floor = 30;

    // Position margin notes aligned to their highlighted spans in reading order
    const orderedNotes = [...marginNotes].map((note) => {
      const span = sheetRef.current?.querySelector(`[data-note-id="${note.id}"]`);
      const rect = span?.getBoundingClientRect();
      return { note, span, idealTop: rect ? rect.top - marginRect.top - 10 : null };
    });

    orderedNotes.sort((a, b) => (a.idealTop ?? 9999) - (b.idealTop ?? 9999));

    for (const entry of orderedNotes) {
      const el = marginRef.current.querySelector(`[data-card-id="${entry.note.id}"]`);
      const h = el ? el.offsetHeight : 84;
      const top = Math.max(entry.idealTop ?? floor, floor);
      nextTops[entry.note.id] = top;
      floor = top + h + 12;
    }

    setNoteTops(nextTops);

    // Compute SVG curves using the newly scheduled note positions
    const nextThreads = [];
    for (const entry of orderedNotes) {
      if (!entry.span) continue;
      const rects = entry.span.getClientRects();
      const lastRect = rects[rects.length - 1];
      if (!lastRect) continue;
      const noteTop = nextTops[entry.note.id];
      const x1 = lastRect.right - deskRect.left + 4;
      const y1 = lastRect.top + lastRect.height / 2 - deskRect.top;
      const x2 = marginRect.left - deskRect.left - 2;
      const y2 = marginRect.top + noteTop + 20 - deskRect.top;
      const stroke = entry.note.kind === 'card' ? '#30A872' : '#D8B000';
      nextThreads.push({
        id: entry.note.id,
        d: `M ${x1} ${y1} C ${x1 + 56} ${y1}, ${x2 - 56} ${y2}, ${x2} ${y2}`,
        x2,
        y2,
        stroke,
      });
    }
    setThreads(nextThreads);
  }, [marginNotes, focusMode]);

  useLayoutEffect(() => {
    computeThreads();
  }, [computeThreads, page?.index, readerPrefs, displayOpen]);

  useEffect(() => {
    const onResize = () => computeThreads();
    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(computeThreads) : null;
    if (ro && sheetRef.current) ro.observe(sheetRef.current);
    document.fonts?.ready?.then(computeThreads);
    return () => {
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
    };
  }, [computeThreads]);

  function handleSelection() {
    const sel = window.getSelection();
    const text = sel?.toString().trim();
    if (!text || text.length < 4 || !sheetRef.current || !sel.rangeCount) {
      setSelectionPop(null);
      return;
    }
    const range = sel.getRangeAt(0);
    if (!sheetRef.current.contains(range.commonAncestorContainer)) {
      setSelectionPop(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    const sh = sheetRef.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left - sh.left, sh.width - 252));
    const top = Math.max(8, rect.top - sh.top - 48);
    setSelectionPop({ text, left, top });
  }

  function clearSelection() {
    setSelectionPop(null);
    window.getSelection()?.removeAllRanges();
  }

  const prevPage = pages[pagePos - 1];
  const nextPage = pages[pagePos + 1];
  const prevPageIndex = prevPage?.index ?? null;
  const nextPageIndex = nextPage?.index ?? null;

  useEffect(() => {
    function onKeyDown(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        return;
      }
      if (document.querySelector('dialog[open]')) return;

      if (e.key === 'ArrowLeft' && prevPageIndex !== null) {
        e.preventDefault();
        onChangePage(prevPageIndex);
      } else if (e.key === 'ArrowRight' && nextPageIndex !== null) {
        e.preventDefault();
        onChangePage(nextPageIndex);
      } else if (e.key.toLowerCase() === 'f' && onToggleFocus) {
        e.preventDefault();
        onToggleFocus();
      } else if (e.key === 'Escape') {
        if (displayOpen) {
          e.preventDefault();
          setDisplayOpen(false);
        } else if (focusMode && onToggleFocus) {
          e.preventDefault();
          onToggleFocus();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prevPageIndex, nextPageIndex, onChangePage, onToggleFocus, focusMode, displayOpen]);

  function stepSize(delta) {
    const idx = SIZE_OPTIONS.indexOf(readerPrefs.size);
    const nextIdx = Math.max(0, Math.min(SIZE_OPTIONS.length - 1, idx + delta));
    setReaderPrefs((p) => ({ ...p, size: SIZE_OPTIONS[nextIdx] }));
  }

  if (!page) return null;

  const fontClass =
    readerPrefs.font === 'serif'
      ? 'font-serif-doc'
      : readerPrefs.font === 'wide'
      ? 'ap-reader-wide-spacing'
      : '';
  const sizeIndex = SIZE_OPTIONS.indexOf(readerPrefs.size);

  return (
    <main
      ref={deskRef}
      style={focusMode ? { '--reader-max-w': readerPrefs.wideColumn ? '860px' : '720px' } : undefined}
      className={`ap-desk ${focusMode ? 'ap-desk-focus mx-auto w-full' : ''}`}
    >
      {/* Signature margin threads SVG */}
      {!focusMode && !isNarrow && threads.length > 0 && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        >
          {threads.map((t) => (
            <g key={t.id}>
              <path d={t.d} fill="none" stroke={t.stroke} strokeWidth="1.5" />
              <circle cx={t.x2} cy={t.y2} r="3" fill={t.stroke} />
            </g>
          ))}
        </svg>
      )}

      {focusMode && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2.5 px-1">
          <div className="min-w-0">
            <span className="text-[0.9rem] font-semibold text-[var(--ink)]">{module.title}</span>
            <span className="num ml-2 text-[var(--mute)]">
              p. {page.index} / {module.total_pages || pages.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {focusTimer}
            <button
              type="button"
              onClick={onToggleFocus}
              className="ap-btn-ghost py-1.5 text-[0.82rem]"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              Exit focus (Esc)
            </button>
          </div>
        </div>
      )}

      {/* Paper Document Sheet */}
      <article
        ref={sheetRef}
        data-paper={readerPrefs.paper}
        onMouseUp={handleSelection}
        onKeyUp={handleSelection}
        className="ap-sheet relative min-w-0 px-5 pb-8 pt-4 transition-colors sm:px-12 sm:pt-6"
      >
        {/* Top Compact Page Bar + Reader Accessibility Controls */}
        <div className="mb-5 flex items-center justify-between gap-1.5 border-b border-[var(--rule)] pb-3 text-[0.84rem] text-[var(--mute)] sm:gap-2">
          <button
            type="button"
            disabled={!prevPage}
            onClick={() => prevPage && onChangePage(prevPage.index)}
            aria-label="Previous page"
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-[7px] px-2 py-1 font-medium text-[var(--ink)] transition-colors hover:bg-[var(--ground)]/50 sm:px-2.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Prev</span>
          </button>

          <label className="inline-flex min-w-0 items-center gap-1 text-[0.8rem] text-[var(--mute)] sm:gap-1.5">
            <span className="hidden sm:inline">Page</span>
            <select
              id="reader-page-select"
              name="page"
              aria-label="Select page"
              value={page.index}
              onChange={(e) => onChangePage(Number(e.target.value))}
              className="num rounded-[7px] border border-[var(--rule)] bg-[var(--sheet)] px-1.5 py-0.5 text-[var(--ink)] focus:border-[var(--navy)] focus:outline-none sm:px-2"
            >
              {pages.map((p) => (
                <option key={p.index} value={p.index}>
                  {p.index}
                </option>
              ))}
            </select>
            <span className="num whitespace-nowrap">/ {module.total_pages || pages.length}</span>
          </label>

          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <Tooltip content="Reading display (size, font, tint)" side="bottom">
              <button
                type="button"
                aria-expanded={displayOpen}
                onClick={() => setDisplayOpen((o) => !o)}
                className={`min-h-[34px] rounded-[7px] px-2 py-1 text-[0.8rem] font-semibold transition-colors sm:px-2.5 ${
                  displayOpen
                    ? 'bg-[var(--ink)] text-[var(--sheet)]'
                    : 'text-[var(--ink)] hover:bg-[var(--ground)]/50'
                }`}
              >
                Aa
              </button>
            </Tooltip>
            {onToggleFocus && (
              <Tooltip content={focusMode ? 'Exit focus mode (F)' : 'Reading focus mode (F)'} side="bottom">
                <button
                  type="button"
                  onClick={onToggleFocus}
                  aria-label={focusMode ? 'Exit focus mode' : 'Enter focus mode'}
                  className="grid h-[34px] w-[34px] place-items-center rounded-[7px] text-[var(--ink)] transition-colors hover:bg-[var(--ground)]/50"
                >
                  {focusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                </button>
              </Tooltip>
            )}
            <button
              type="button"
              disabled={!nextPage}
              onClick={() => nextPage && onChangePage(nextPage.index)}
              aria-label="Next page"
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-[7px] px-2 py-1 font-medium text-[var(--ink)] transition-colors hover:bg-[var(--ground)]/50 sm:px-2.5"
            >
              <span className="hidden sm:inline">Next</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Reading Accessibility & Display Bar */}
        {displayOpen && (
          <div
            role="region"
            aria-label="Reading display settings"
            className="no-print mb-5 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-[10px] border border-[var(--rule)] px-3.5 py-2.5 text-[0.78rem]"
          >
            <div className="flex items-center gap-1">
              <span className="mr-1 text-[var(--mute)]">Size</span>
              <button
                type="button"
                disabled={sizeIndex <= 0}
                onClick={() => stepSize(-1)}
                aria-label="Decrease font size"
                className="rounded border border-[var(--rule)] px-2 py-0.5 font-semibold text-[var(--ink)]"
              >
                A-
              </button>
              <span className="num w-6 text-center text-[var(--ink)]">{readerPrefs.size.toUpperCase()}</span>
              <button
                type="button"
                disabled={sizeIndex >= SIZE_OPTIONS.length - 1}
                onClick={() => stepSize(1)}
                aria-label="Increase font size"
                className="rounded border border-[var(--rule)] px-2 py-0.5 font-semibold text-[var(--ink)]"
              >
                A+
              </button>
            </div>

            <div className="flex items-center gap-1">
              <span className="mr-1 text-[var(--mute)]">Spacing</span>
              {[
                { id: 'tight', label: 'Compact' },
                { id: 'normal', label: 'Standard' },
                { id: 'relaxed', label: 'Relaxed' },
              ].map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => setReaderPrefs((p) => ({ ...p, spacing: sp.id }))}
                  className={`rounded px-2 py-0.5 font-medium ${
                    readerPrefs.spacing === sp.id
                      ? 'bg-[var(--ink)] text-[var(--sheet)]'
                      : 'text-[var(--ink)]'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <span className="mr-1 text-[var(--mute)]">Font</span>
              {[
                { id: 'serif', label: 'Serif' },
                { id: 'sans', label: 'Sans' },
                { id: 'wide', label: 'Wide' },
              ].map((fn) => (
                <button
                  key={fn.id}
                  type="button"
                  onClick={() => setReaderPrefs((p) => ({ ...p, font: fn.id }))}
                  className={`rounded px-2 py-0.5 font-medium ${
                    readerPrefs.font === fn.id
                      ? 'bg-[var(--ink)] text-[var(--sheet)]'
                      : 'text-[var(--ink)]'
                  }`}
                >
                  {fn.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[var(--mute)]">Paper</span>
              {PAPER_OPTIONS.map((opt) => {
                const active = readerPrefs.paper === opt.id;
                return (
                  <Tooltip key={opt.id} content={opt.label} side="bottom">
                    <button
                      type="button"
                      aria-label={`${opt.label} paper theme`}
                      aria-pressed={active}
                      onClick={() => setReaderPrefs((p) => ({ ...p, paper: opt.id }))}
                      style={{ backgroundColor: opt.swatch, borderColor: active ? 'var(--ink)' : opt.border }}
                      className={`h-5 w-5 rounded-full border-2 ${active ? 'ring-2 ring-[var(--ink)] ring-offset-1' : ''}`}
                    />
                  </Tooltip>
                );
              })}
            </div>

            {focusMode && (
              <button
                type="button"
                onClick={() => setReaderPrefs((p) => ({ ...p, wideColumn: !p.wideColumn }))}
                className={`rounded border border-[var(--rule)] px-2 py-0.5 font-medium ${
                  readerPrefs.wideColumn ? 'bg-[var(--ink)] text-[var(--sheet)]' : 'text-[var(--ink)]'
                }`}
              >
                {readerPrefs.wideColumn ? 'Wide column' : 'Standard width'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setReaderPrefs(DEFAULT_READER_PREFS)}
              aria-label="Reset reading display settings"
              className="ml-auto inline-flex items-center gap-1 rounded px-2 py-0.5 text-[var(--mute)] hover:text-[var(--ink)]"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
        )}

        <div
          style={{
            fontSize: SIZE_MAP[readerPrefs.size],
            lineHeight: SPACING_MAP[readerPrefs.spacing],
          }}
          className={`${fontClass} text-[var(--ink)]`}
        >
          <h2 className="mb-4 text-[1.35em] font-semibold leading-[1.28] tracking-[-0.015em] text-[var(--ink)]">
            {renderHighlightedText(page.heading, marginNotes)}
          </h2>

          <div className="space-y-3.5">
            {page.blocks.map((block, idx) =>
              block.type === 'h3' ? (
                <h3
                  key={idx}
                  className="pt-2.5 text-[1.08em] font-semibold tracking-[-0.01em] text-[var(--ink)]"
                >
                  {block.text}
                </h3>
              ) : (
                <p key={idx} className="text-pretty">
                  {renderHighlightedText(block.text, marginNotes)}
                </p>
              )
            )}
          </div>
        </div>

        {/* Dual Highlight Floating Menu */}
        {selectionPop && (
          <div
            role="toolbar"
            aria-label="Selection actions"
            style={{ left: `${selectionPop.left}px`, top: `${selectionPop.top}px` }}
            className="absolute z-10 flex items-center gap-1 rounded-[10px] bg-[var(--navy)] p-1 text-[0.82rem] text-white shadow-[0_10px_24px_rgba(20,30,60,0.28)]"
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onAddToDeck({ back: selectionPop.text, pageNumber: page.index, anchor: selectionPop.text });
                clearSelection();
              }}
              className="flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 font-medium transition-colors hover:bg-[var(--navy-2)]"
            >
              <Layers className="h-3.5 w-3.5" />
              Add to Deck
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onAddToReviewer({ text: selectionPop.text, pageNumber: page.index, anchor: selectionPop.text });
                clearSelection();
              }}
              className="flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 font-medium transition-colors hover:bg-[var(--navy-2)]"
            >
              <ListPlus className="h-3.5 w-3.5" />
              Add to Reviewer
            </button>
          </div>
        )}

        <p className="mt-5 text-[0.79rem] text-[var(--mute)]">
          Tip: Select any passage in the sheet to add it directly to your flashcard deck or draft
          reviewer.
        </p>

        {/* Bottom Sheet Pager */}
        <div className="mt-5 flex items-center justify-between border-t border-[var(--rule)] pt-3.5 text-[0.85rem] text-[var(--mute)]">
          <button
            type="button"
            disabled={!prevPage}
            onClick={() => prevPage && onChangePage(prevPage.index)}
            className="inline-flex items-center gap-1.5 rounded-[7px] px-2 py-1.5 transition-colors hover:bg-[var(--ground)]/50 hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{prevPage ? `p. ${prevPage.index}` : 'Start'}</span>
          </button>

          <span className="num">{page.section}</span>

          <button
            type="button"
            disabled={!nextPage}
            onClick={() => nextPage && onChangePage(nextPage.index)}
            className="inline-flex items-center gap-1.5 rounded-[7px] px-2 py-1.5 transition-colors hover:bg-[var(--ground)]/50 hover:text-[var(--ink)]"
          >
            <span>{nextPage ? `p. ${nextPage.index}` : 'End'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </article>

      {/* Threaded Margin Column */}
      {!focusMode && (
        <aside
          ref={marginRef}
          aria-label="Notes linked to this page"
          className={isNarrow ? 'relative' : 'relative min-h-[240px]'}
        >
          <div
            className={`flex items-center gap-3.5 text-[0.8rem] text-[var(--mute)] ${
              isNarrow ? 'mb-3' : 'mb-2'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[var(--hl)]" />
              Reviewer line
            </span>
            <span className="flex items-center gap-1.5">
              <i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[var(--deck)]" />
              Flashcard
            </span>
          </div>

          {marginNotes.length === 0 ? (
            <div className="ap-card p-4 text-[0.86rem] text-[var(--mute)]">
              No reviewer lines or flashcards linked to page {page.index} yet. Highlight text on the
              sheet or click <strong className="text-[var(--ink)]">Generate reviewer</strong>.
            </div>
          ) : (
            <div className={isNarrow ? 'space-y-2.5' : ''}>
              {marginNotes.map((note) => {
                const positioned = !isNarrow && noteTops[note.id] !== undefined;
                return (
                  <div
                    key={note.id}
                    data-card-id={note.id}
                    style={positioned ? { position: 'absolute', left: 0, right: 0, top: `${noteTops[note.id]}px` } : undefined}
                    className="ap-card relative px-3.5 py-3 pr-9 text-[0.88rem] transition-all"
                  >
                    <div className="mb-1 flex items-center gap-2 text-[0.76rem] text-[var(--mute)]">
                      <i
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
                        style={{ background: note.kind === 'card' ? 'var(--deck)' : 'var(--hl)' }}
                      />
                      <span className="truncate font-medium">{note.label}</span>
                    </div>
                    <p className="leading-snug text-[var(--ink)]">{note.body}</p>
                    <Tooltip content="Prune in 1 click" side="left" className="absolute right-2 top-2 inline-flex">
                      <button
                        type="button"
                        onClick={() =>
                          note.kind === 'card' ? onDeleteCard(note.id) : onPruneReviewer(note.id)
                        }
                        aria-label={`Remove ${note.label}`}
                        className="grid h-7 w-7 place-items-center rounded-[7px] text-[var(--mute)] transition-colors hover:bg-[var(--miss-soft)] hover:text-[var(--miss)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </Tooltip>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      )}

      {/* Collapsible Full-width Glossary Card (native <details> for Ctrl+F + a11y) */}
      {!focusMode && (
        <section
          aria-label="Extracted glossary"
          className="ap-card relative col-span-full mx-auto w-full max-w-[1044px] px-5 py-3.5 sm:px-6"
        >
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-2.5 pr-20 select-none sm:pr-44 [&::-webkit-details-marker]:hidden">
              <ChevronDown className="h-4 w-4 shrink-0 text-[var(--mute)] transition-transform group-open:rotate-180" />
              <h3 className="text-[0.95rem] font-semibold text-[var(--ink)]">Glossary</h3>
              <span className="num text-[var(--mute)]">
                {glossary.length} terms
                <span className="hidden sm:inline"> · p. 1–{module.total_pages}</span>
              </span>
            </summary>

            <div className="mt-3 grid grid-cols-1 gap-x-7 sm:grid-cols-2 lg:grid-cols-3">
              {glossary.map((entry) => (
                <div
                  key={entry.term}
                  className="border-t border-[var(--rule)] py-2.5 text-[0.88rem]"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <strong className="font-semibold text-[var(--ink)]">{entry.term}</strong>
                    {entry.page_number && (
                      <button
                        type="button"
                        onClick={() => onChangePage(entry.page_number)}
                        className="num text-[0.72rem] text-[var(--navy)] hover:underline"
                      >
                        p. {entry.page_number}
                      </button>
                    )}
                  </div>
                  <p className="mt-0.5 text-[var(--mute)]">{entry.definition}</p>
                </div>
              ))}
            </div>
          </details>

          <button
            type="button"
            onClick={onOpenPrint}
            className="absolute right-5 top-3.5 inline-flex items-center gap-1.5 text-[0.84rem] font-semibold text-[var(--navy)] hover:underline sm:right-6"
          >
            <Printer className="h-4 w-4" />
            <span className="hidden sm:inline">Print cheat sheet</span>
            <span className="sm:hidden">Print</span>
          </button>
        </section>
      )}
    </main>
  );
}
