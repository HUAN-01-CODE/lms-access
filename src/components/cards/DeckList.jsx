import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BadgeCheck,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Printer,
  ScanText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { Tooltip } from '../common/Tooltip';
import {
  downloadTextFile,
  formatAnkiTsv,
  formatClipboardTsv,
  formatGizmoCsv,
} from '../../engine/cardExport';

export function DeckList({
  decks,
  cards,
  onAddCard,
  onEditCard,
  onDeleteCard,
  onRunRegexExtract,
  onJumpToPage,
  onOpenPrint,
}) {
  const [activeDeckId, setActiveDeckId] = useState('all');
  const [pageFilter, setPageFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [extractMsg, setExtractMsg] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [includePageInExport, setIncludePageInExport] = useState(true);
  const [copyStatus, setCopyStatus] = useState('');

  const { deckById, deckCounts, pageNumbers } = useMemo(() => {
    const byId = new Map(decks.map((d) => [d.id, d]));
    const counts = new Map();
    const pages = new Set();
    for (const c of cards) {
      counts.set(c.deck_id, (counts.get(c.deck_id) || 0) + 1);
      if (c.page_number) pages.add(c.page_number);
    }
    return {
      deckById: byId,
      deckCounts: counts,
      pageNumbers: [...pages].sort((a, b) => a - b),
    };
  }, [decks, cards]);

  const visibleCards = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      if (activeDeckId !== 'all' && c.deck_id !== activeDeckId) return false;
      if (pageFilter !== 'all' && c.page_number !== pageFilter) return false;
      if (needle) {
        const hay = `${c.front} ${c.back}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [cards, activeDeckId, pageFilter, searchQuery]);

  async function handleRegex() {
    const count = await onRunRegexExtract();
    setExtractMsg(
      count > 0
        ? `Extracted ${count} new definition card${count === 1 ? '' : 's'} from this module.`
        : 'All detected definitions in this module are already in your decks.'
    );
  }

  const hasFilters = activeDeckId !== 'all' || pageFilter !== 'all' || searchQuery.trim() !== '';
  const activeDeckName =
    activeDeckId === 'all'
      ? 'Access+ Study Deck'
      : deckById.get(activeDeckId)?.title || 'Access+ Study Deck';
  const exportSlug =
    activeDeckName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'deck';

  return (
    <main className="ap-page space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveDeckId('all')}
            className={`rounded-lg px-3 py-1.5 text-[0.84rem] font-medium transition-colors ${
              activeDeckId === 'all'
                ? 'bg-[var(--navy)] text-white'
                : 'bg-white text-[var(--ink)] hover:bg-[#F3F5F9]'
            }`}
          >
            All cards <span className="num ml-1 opacity-80">{cards.length}</span>
          </button>
          {decks.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setActiveDeckId(d.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[0.84rem] font-medium transition-colors ${
                activeDeckId === d.id
                  ? 'bg-[var(--navy)] text-white'
                  : 'bg-white text-[var(--ink)] hover:bg-[#F3F5F9]'
              }`}
            >
              {d.is_official && <BadgeCheck className="h-3.5 w-3.5 text-[var(--ok)]" />}
              <span>{d.title}</span>
              <span className="num opacity-75">{deckCounts.get(d.id) || 0}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Tooltip content="Finds 'Term: definition' entries across module pages">
            <button type="button" onClick={handleRegex} className="ap-btn-ghost py-1.5 text-[0.83rem]">
              <ScanText className="h-3.5 w-3.5 text-[var(--navy)]" />
              Extract terms
            </button>
          </Tooltip>
          <button type="button" onClick={onOpenPrint} className="ap-btn-ghost py-1.5 text-[0.83rem]">
            <Printer className="h-3.5 w-3.5" />
            Cheat sheet
          </button>
          <button
            type="button"
            disabled={visibleCards.length === 0}
            onClick={() => {
              setCopyStatus('');
              setExportOpen(true);
            }}
            className="ap-btn-ghost py-1.5 text-[0.83rem]"
          >
            <Download className="h-3.5 w-3.5 text-[var(--navy)]" />
            Export
          </button>
          <button type="button" onClick={() => onAddCard({})} className="ap-btn py-1.5 text-[0.83rem]">
            <Plus className="h-3.5 w-3.5" />
            New card
          </button>
        </div>
      </div>

      {/* Lightweight search + page filter bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[200px] flex-1 sm:max-w-[320px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--mute)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter cards by term or definition…"
            aria-label="Filter flashcards"
            className="ap-input py-1.5 pl-8 pr-8 text-[0.86rem]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded text-[var(--mute)] hover:bg-[var(--ground)] hover:text-[var(--ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {pageNumbers.length > 0 && (
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter cards by page">
            <button
              type="button"
              onClick={() => setPageFilter('all')}
              className={`rounded-md px-2.5 py-1 text-[0.78rem] font-medium transition-colors ${
                pageFilter === 'all'
                  ? 'bg-[var(--navy)] text-white'
                  : 'bg-white text-[var(--ink)] hover:bg-[#F3F5F9]'
              }`}
            >
              All pages
            </button>
            {pageNumbers.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => setPageFilter(num)}
                className={`num rounded-md px-2 py-1 text-[0.74rem] transition-colors ${
                  pageFilter === num
                    ? 'bg-[var(--navy)] text-white'
                    : 'bg-white text-[var(--ink)] hover:bg-[#F3F5F9]'
                }`}
              >
                p. {num}
              </button>
            ))}
          </div>
        )}
      </div>

      {extractMsg && (
        <div className="rounded-[10px] bg-[var(--deck-soft)] px-4 py-2 text-[0.84rem] text-[#175939]">
          {extractMsg}
        </div>
      )}

      {visibleCards.length === 0 ? (
        <div className="ap-card p-6 text-center text-[0.88rem] text-[var(--mute)]">
          No flashcards match your current filter.
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setActiveDeckId('all');
                setPageFilter('all');
                setSearchQuery('');
              }}
              className="ml-2 font-semibold text-[var(--navy)] hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
          {visibleCards.map((card) => {
            const deck = deckById.get(card.deck_id);
            return (
              <article key={card.id} className="ap-card flex flex-col justify-between p-4">
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-[0.74rem] text-[var(--mute)]">
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                      <i className="inline-block h-2 w-2 shrink-0 rounded-[2px] bg-[var(--deck)]" />
                      <span className="truncate">
                        {deck?.is_official ? 'Official Class Deck' : deck?.title || 'Personal'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onJumpToPage(card.page_number)}
                      className="num inline-flex shrink-0 items-center gap-0.5 text-[0.72rem] text-[var(--navy)] hover:underline"
                    >
                      p. {card.page_number}
                      <ArrowUpRight className="h-3 w-3" />
                    </button>
                  </div>
                  <h3 className="text-[0.95rem] font-semibold leading-snug text-[var(--ink)]">
                    {card.front}
                  </h3>
                  <p className="mt-1 text-[0.84rem] leading-snug text-[var(--mute)]">{card.back}</p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[var(--rule)] pt-2.5 text-[0.75rem] text-[var(--mute)]">
                  <div className="flex items-center gap-2.5">
                    <Tooltip content="Stability: estimated days before memory fades">
                      <span tabIndex={0} className="num cursor-help underline decoration-dotted underline-offset-2">
                        S {card.stability}
                      </span>
                    </Tooltip>
                    <Tooltip content="Card difficulty rating (1–10)">
                      <span tabIndex={0} className="num cursor-help underline decoration-dotted underline-offset-2">
                        D {card.difficulty}
                      </span>
                    </Tooltip>
                    <span className="truncate">{card.due_label}</span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <Tooltip content="Edit card">
                      <button
                        type="button"
                        onClick={() => onEditCard(card)}
                        aria-label={`Edit ${card.front}`}
                        className="grid h-7 w-7 place-items-center rounded-md hover:bg-[var(--ground)] hover:text-[var(--ink)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </Tooltip>
                    <Tooltip content="Delete card">
                      <button
                        type="button"
                        onClick={() => onDeleteCard(card.id)}
                        aria-label={`Delete ${card.front}`}
                        className="grid h-7 w-7 place-items-center rounded-md hover:bg-[var(--miss-soft)] hover:text-[var(--miss)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </Tooltip>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Export flashcards"
        subtitle={`Exporting ${visibleCards.length} card${visibleCards.length === 1 ? '' : 's'} from ${
          activeDeckId === 'all' ? 'All decks' : activeDeckName
        }.`}
      >
        <div className="space-y-4">
          <label className="flex cursor-pointer items-center gap-2.5 text-[0.86rem] text-[var(--ink)]">
            <input
              type="checkbox"
              checked={includePageInExport}
              onChange={(e) => setIncludePageInExport(e.target.checked)}
              className="h-4 w-4 accent-[var(--navy)]"
            />
            <span>Include source page citation (p. X) on card back</span>
          </label>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${exportSlug}-anki.txt`,
                  formatAnkiTsv(visibleCards, {
                    deckName: activeDeckName,
                    includePage: includePageInExport,
                  })
                )
              }
              className="flex w-full items-center justify-between gap-3 rounded-[10px] border border-[var(--rule)] bg-white px-4 py-3 text-left transition-colors hover:border-[var(--navy)] hover:bg-[#FAFBFD]"
            >
              <div className="flex items-center gap-3">
                <FileText className="h-4 w-4 shrink-0 text-[var(--navy)]" />
                <div>
                  <div className="text-[0.9rem] font-semibold text-[var(--ink)]">
                    Download Anki deck (.txt)
                  </div>
                  <div className="text-[0.78rem] text-[var(--mute)]">
                    Headered TSV with deck and page tags for Anki File → Import.
                  </div>
                </div>
              </div>
              <Download className="h-4 w-4 text-[var(--mute)]" />
            </button>

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${exportSlug}-gizmo.csv`,
                  formatGizmoCsv(visibleCards, { includePage: includePageInExport }),
                  'text/csv;charset=utf-8'
                )
              }
              className="flex w-full items-center justify-between gap-3 rounded-[10px] border border-[var(--rule)] bg-white px-4 py-3 text-left transition-colors hover:border-[var(--navy)] hover:bg-[#FAFBFD]"
            >
              <div className="flex items-center gap-3">
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--navy)]" />
                <div>
                  <div className="text-[0.9rem] font-semibold text-[var(--ink)]">
                    Download Gizmo CSV (.csv)
                  </div>
                  <div className="text-[0.78rem] text-[var(--mute)]">
                    UTF-8 CSV with Front and Back columns for Gizmo or spreadsheets.
                  </div>
                </div>
              </div>
              <Download className="h-4 w-4 text-[var(--mute)]" />
            </button>

            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    formatClipboardTsv(visibleCards, { includePage: includePageInExport })
                  );
                  setCopyStatus(`Copied ${visibleCards.length} tab-separated card${visibleCards.length === 1 ? '' : 's'} to clipboard.`);
                } catch {
                  setCopyStatus('Clipboard permission denied. Use the .txt or .csv download above.');
                }
              }}
              className="flex w-full items-center justify-between gap-3 rounded-[10px] border border-[var(--rule)] bg-white px-4 py-3 text-left transition-colors hover:border-[var(--navy)] hover:bg-[#FAFBFD]"
            >
              <div className="flex items-center gap-3">
                <Copy className="h-4 w-4 shrink-0 text-[var(--navy)]" />
                <div>
                  <div className="text-[0.9rem] font-semibold text-[var(--ink)]">
                    Copy tab-separated text
                  </div>
                  <div className="text-[0.78rem] text-[var(--mute)]">
                    Paste directly into Gizmo text import or Anki notes.
                  </div>
                </div>
              </div>
            </button>
          </div>

          {copyStatus && (
            <p role="status" className="rounded-[9px] bg-[var(--deck-soft)] px-3.5 py-2 text-[0.83rem] text-[#155937]">
              {copyStatus}
            </p>
          )}
        </div>
      </Modal>
    </main>
  );
}
