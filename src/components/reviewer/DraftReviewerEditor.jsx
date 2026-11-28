import { useMemo, useState } from 'react';
import { ArrowUpRight, Plus, Printer, RefreshCw, X } from 'lucide-react';
import { Tooltip } from '../common/Tooltip';

export function DraftReviewerEditor({
  module,
  items,
  glossary,
  onPrune,
  onAddManual,
  onRegenerate,
  onJumpToPage,
  onOpenPrint,
}) {
  const pages = module.pages || [];
  const [subView, setSubView] = useState('summary'); // 'summary' | 'glossary'
  const [pageFilter, setPageFilter] = useState('all');
  const [draftText, setDraftText] = useState('');
  const [draftPage, setDraftPage] = useState(pages[0]?.index || 1);

  const pageHeadingByIndex = useMemo(() => {
    const map = new Map();
    for (const p of pages) map.set(p.index, p.heading);
    return map;
  }, [pages]);

  const filterPages = useMemo(() => {
    if (pages.length) return pages.map((p) => p.index);
    const set = new Set();
    for (const item of items) if (item.page_number) set.add(item.page_number);
    for (const g of glossary) if (g.page_number) set.add(g.page_number);
    return [...set].sort((a, b) => a - b);
  }, [pages, items, glossary]);

  const groupedItems = useMemo(() => {
    const groups = new Map();
    for (const item of items) {
      if (pageFilter !== 'all' && item.page_number !== pageFilter) continue;
      const key = item.page_number || 1;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    return [...groups.entries()].sort(([a], [b]) => a - b);
  }, [items, pageFilter]);

  const visibleGlossary = useMemo(
    () =>
      pageFilter === 'all'
        ? glossary
        : glossary.filter((g) => g.page_number === pageFilter),
    [glossary, pageFilter]
  );

  function handleAdd(e) {
    e.preventDefault();
    const text = draftText.trim();
    if (!text) return;
    const targetPage = pageFilter !== 'all' ? pageFilter : Number(draftPage) || 1;
    onAddManual({
      text,
      pageNumber: targetPage,
      anchor: text.slice(0, 48),
    });
    setDraftText('');
  }

  return (
    <main className="ap-page">
      <section className="ap-sheet p-5 sm:p-7">
        {/* Sheet Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-3.5">
          <div>
            <h2 className="text-[1.12rem] font-semibold text-[var(--ink)]">
              Study Reviewer
            </h2>
            <p className="text-[0.82rem] text-[var(--mute)]">
              Key takeaways grouped by page. Click <span className="font-semibold">×</span> on any
              line to remove it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Tooltip content="Refresh auto-selected key sentences from this module">
              <button type="button" onClick={onRegenerate} className="ap-btn-ghost py-1.5 text-[0.83rem]">
                <RefreshCw className="h-3.5 w-3.5 text-[var(--navy)]" />
                Refresh notes
              </button>
            </Tooltip>
            <button type="button" onClick={onOpenPrint} className="ap-btn py-1.5 text-[0.83rem]">
              <Printer className="h-3.5 w-3.5" />
              Print cheat sheet
            </button>
          </div>
        </div>

        {/* Summary | Glossary Sub-toggle + Page Filter Pills */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="ap-tabs" role="tablist" aria-label="Reviewer sections">
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'summary'}
              onClick={() => setSubView('summary')}
              className="ap-tab inline-flex items-center gap-1.5 py-1 text-[0.84rem]"
            >
              Summary <span className="num text-[0.72rem] opacity-75">{items.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'glossary'}
              onClick={() => setSubView('glossary')}
              className="ap-tab inline-flex items-center gap-1.5 py-1 text-[0.84rem]"
            >
              Glossary <span className="num text-[0.72rem] opacity-75">{glossary.length}</span>
            </button>
          </div>

          {filterPages.length > 0 && (
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by page">
              <button
                type="button"
                onClick={() => setPageFilter('all')}
                className={`rounded-md px-2.5 py-1 text-[0.78rem] font-medium transition-colors ${
                  pageFilter === 'all'
                    ? 'bg-[var(--navy)] text-white'
                    : 'bg-[var(--ground)] text-[var(--ink)] hover:bg-[var(--ground-2)]'
                }`}
              >
                All
              </button>
              {filterPages.map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => {
                    setPageFilter(num);
                    setDraftPage(num);
                  }}
                  className={`num rounded-md px-2 py-1 text-[0.74rem] transition-colors ${
                    pageFilter === num
                      ? 'bg-[var(--navy)] text-white'
                      : 'bg-[var(--ground)] text-[var(--ink)] hover:bg-[var(--ground-2)]'
                  }`}
                >
                  p. {num}
                </button>
              ))}
            </div>
          )}
        </div>

        {subView === 'summary' ? (
          <>
            {/* Compact single-row Add line form */}
            <form onSubmit={handleAdd} className="mt-3.5 flex flex-nowrap items-center gap-2">
              <input
                type="text"
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                placeholder="Add a manual reviewer bullet…"
                aria-label="New reviewer note"
                className="ap-input min-w-0 flex-1 py-1.5 text-[0.88rem]"
              />
              <select
                value={pageFilter !== 'all' ? pageFilter : draftPage}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setDraftPage(val);
                  if (pageFilter !== 'all') setPageFilter(val);
                }}
                aria-label="Source page"
                className="ap-input num w-[72px] shrink-0 px-2 py-1.5 text-[0.78rem] sm:w-[84px]"
              >
                {filterPages.map((num) => (
                  <option key={num} value={num}>
                    p. {num}
                  </option>
                ))}
              </select>
              <button type="submit" className="ap-btn shrink-0 px-3 py-1.5 text-[0.84rem]">
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Add line</span>
                <span className="sm:hidden">Add</span>
              </button>
            </form>

            {/* Compact Grouped Study Sheet */}
            <div className="mt-4 space-y-3.5">
              {groupedItems.length === 0 ? (
                <div className="rounded-[9px] border border-dashed border-[var(--rule)] p-5 text-center text-[0.86rem] text-[var(--mute)]">
                  {items.length === 0 ? (
                    <>
                      Your reviewer is empty. Click{' '}
                      <strong className="text-[var(--ink)]">Refresh notes</strong> to extract key
                      sentences from {module.title}.
                    </>
                  ) : (
                    <>
                      No reviewer bullets on page {pageFilter}.{' '}
                      <button
                        type="button"
                        onClick={() => setPageFilter('all')}
                        className="font-semibold text-[var(--navy)] hover:underline"
                      >
                        Show all pages
                      </button>
                    </>
                  )}
                </div>
              ) : (
                groupedItems.map(([pageNum, groupItems]) => {
                  const heading = pageHeadingByIndex.get(pageNum);
                  return (
                    <div key={pageNum}>
                      <div className="mb-1 flex items-center justify-between gap-2 border-b border-[var(--rule)] pb-1">
                        <div className="flex min-w-0 items-baseline gap-2">
                          <h3 className="num shrink-0 font-semibold text-[var(--navy)]">
                            Page {pageNum}
                          </h3>
                          {heading && (
                            <span className="truncate text-[0.8rem] text-[var(--mute)]">
                              {heading}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onJumpToPage(pageNum)}
                          className="num inline-flex shrink-0 items-center gap-0.5 text-[0.74rem] text-[var(--navy)] hover:underline"
                        >
                          p. {pageNum}
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                      </div>

                      <ul className="divide-y divide-[var(--rule)]/60">
                        {groupItems.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-start gap-2.5 py-2 text-[0.89rem]"
                          >
                            <i className="mt-1.5 inline-block h-2 w-2 shrink-0 rounded-[2px] bg-[var(--hl)]" />
                            <p className="min-w-0 flex-1 leading-snug text-[var(--ink)]">
                              {item.text}
                            </p>
                            <Tooltip content={`Jump to page ${item.page_number}`} className="hidden sm:inline-flex">
                              <button
                                type="button"
                                onClick={() => onJumpToPage(item.page_number)}
                                className="num mt-0.5 inline-flex shrink-0 items-center gap-0.5 text-[0.72rem] text-[var(--mute)] hover:text-[var(--navy)] hover:underline"
                              >
                                p. {item.page_number}
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            </Tooltip>
                            <Tooltip content="Prune line" side="left">
                              <button
                                type="button"
                                onClick={() => onPrune(item.id)}
                                aria-label="Prune reviewer line"
                                className="grid h-7 w-7 shrink-0 place-items-center rounded-[7px] text-[var(--mute)] transition-colors hover:bg-[var(--miss-soft)] hover:text-[var(--miss)]"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </Tooltip>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          /* Glossary Sub-view (1 click away at top of sheet) */
          <div className="mt-4">
            {visibleGlossary.length === 0 ? (
              <div className="rounded-[9px] border border-dashed border-[var(--rule)] p-5 text-center text-[0.86rem] text-[var(--mute)]">
                No glossary terms {pageFilter === 'all' ? 'extracted yet.' : `on page ${pageFilter}.`}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                {visibleGlossary.map((g) => (
                  <div
                    key={g.term}
                    className="border-t border-[var(--rule)] py-2 text-[0.86rem]"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <strong className="font-semibold text-[var(--ink)]">{g.term}</strong>
                      {g.page_number && (
                        <button
                          type="button"
                          onClick={() => onJumpToPage(g.page_number)}
                          className="num inline-flex items-center gap-0.5 text-[0.72rem] text-[var(--navy)] hover:underline"
                        >
                          p. {g.page_number}
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    <p className="mt-0.5 leading-snug text-[var(--mute)]">{g.definition}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
