import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ListFilter, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppShell } from '../../components/common/AppShell';
import { PomodoroTimer } from '../../components/common/PomodoroTimer';
import { Modal } from '../../components/common/Modal';
import { UnifiedReader } from '../../components/reader/UnifiedReader';
import { DraftReviewerEditor } from '../../components/reviewer/DraftReviewerEditor';
import { DeckList } from '../../components/cards/DeckList';
import { CardEditorModal } from '../../components/cards/CardEditorModal';
import { PrintableCheatSheet } from '../../components/cards/PrintableCheatSheet';
import { StudyGames } from '../../components/games/StudyGames';
import { extractModuleGlossary } from '../../engine/reviewerGenerator';
import { buildModuleSearchIndex, searchModulePages } from '../../engine/searchIndex';

export function ModuleWorkspace() {
  const { moduleId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    rooms,
    modules,
    loadingModuleId,
    loadModulePages,
    reviewerItems,
    decks,
    cards,
    runReviewerGenerator,
    addReviewerLine,
    pruneReviewerItem,
    addCard,
    updateCard,
    deleteCard,
    rateCard,
    runRegexExtractor,
  } = useApp();

  const module = modules.find((m) => m.id === moduleId) || modules[0] || null;
  const room = module ? rooms.find((r) => r.id === module.room_id) : null;

  const tab = searchParams.get('tab') || 'read';
  const defaultPage = module?.pages?.[0]?.index || 1;
  const [currentPage, setCurrentPage] = useState(defaultPage);
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(null);
  const [cardModalState, setCardModalState] = useState({ open: false, data: null });
  const [printOpen, setPrintOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [focusMode, setFocusMode] = useState(false);

  useEffect(() => {
    if (tab !== 'read' && focusMode) {
      setFocusMode(false);
    }
  }, [tab, focusMode]);

  useEffect(() => {
    if (module && !module.pages) {
      loadModulePages(module.id);
    }
  }, [module?.id, module?.pages, loadModulePages]);

  useEffect(() => {
    setCurrentPage(defaultPage);
  }, [module?.id, defaultPage]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const moduleReviewers = useMemo(
    () => (module ? reviewerItems.filter((item) => item.module_id === module.id) : []),
    [reviewerItems, module]
  );

  const moduleDecks = useMemo(
    () => (module ? decks.filter((d) => d.module_id === module.id) : []),
    [decks, module]
  );

  const moduleCards = useMemo(
    () => (module ? cards.filter((c) => c.module_id === module.id) : []),
    [cards, module]
  );

  const pageReviewers = useMemo(
    () => moduleReviewers.filter((item) => item.page_number === currentPage),
    [moduleReviewers, currentPage]
  );

  const pageCards = useMemo(
    () => moduleCards.filter((c) => c.page_number === currentPage),
    [moduleCards, currentPage]
  );

  const moduleGlossary = useMemo(() => extractModuleGlossary(module), [module]);
  const searchHandle = useMemo(() => buildModuleSearchIndex(module), [module]);
  const searchHits = useMemo(() => searchModulePages(searchHandle, query), [searchHandle, query]);

  if (!module) {
    return (
      <AppShell
        header={
          <div className="flex items-center gap-2">
            <Link
              to="/student"
              className="grid h-8 w-8 place-items-center rounded-lg text-[var(--mute)] hover:bg-[var(--ground-2)] hover:text-[var(--ink)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <h1 className="text-[1.04rem] font-semibold text-[var(--ink)]">Module Workspace</h1>
          </div>
        }
      >
        <main className="mx-auto max-w-[640px] px-4 py-12">
          <div className="ap-sheet p-8 text-center">
            <h2 className="font-serif-doc text-[1.25rem] font-semibold text-[var(--ink)]">
              No module selected
            </h2>
            <p className="mt-2 text-[0.9rem] text-[var(--mute)]">
              Upload a PDF, DOCX, or PPTX as a Teacher, then open it from your course room.
            </p>
            <Link to="/student" className="ap-btn mt-5">
              Back to rooms
            </Link>
          </div>
        </main>
      </AppShell>
    );
  }

  function setTab(nextTab) {
    if (nextTab === 'read') setSearchParams({});
    else setSearchParams({ tab: nextTab });
  }

  function showToast(message) {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3200);
  }

  function handleGenerateReviewer() {
    const count = runReviewerGenerator(module.id);
    const pageCount = module.pages?.length || 1;
    showToast(`Generated ${count} key study notes across ${pageCount} pages.`);
  }

  function jumpToPage(pageNumber) {
    const exists = module.pages?.some((p) => p.index === pageNumber);
    setCurrentPage(exists ? pageNumber : module.pages?.[0]?.index || 1);
    setTab('read');
    setSearchOpen(false);
  }

  async function handleSaveCard(payload) {
    if (payload.id) {
      await updateCard(payload.id, {
        front: payload.front,
        back: payload.back,
        page_number: payload.pageNumber,
        deck_id: payload.deckId,
      });
      showToast('Updated flashcard.');
    } else {
      await addCard({
        moduleId: module.id,
        deckId: payload.deckId,
        front: payload.front,
        back: payload.back,
        pageNumber: payload.pageNumber,
        anchor: payload.anchor,
      });
      showToast(`Added "${payload.front}" to deck (p. ${payload.pageNumber}).`);
    }
  }

  const isParsing = !module.pages || loadingModuleId === module.id;

  const header = (
    <>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <Link
            to={room ? `/student/rooms/${room.id}` : '/student'}
            aria-label="Back to room"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[var(--mute)] transition-colors hover:bg-[var(--ground-2)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <h1 className="truncate text-[1.04rem] font-semibold text-[var(--ink)]">{module.title}</h1>
        </div>
        <p className="truncate pl-9 text-[0.84rem] text-[var(--mute)]">
          {room ? `${room.code} · ${room.name} · ${room.instructor}` : module.uploaded_by}
        </p>
      </div>

      <div className="hidden flex-1 xl:block" />

      <div className="ap-tabs" role="tablist" aria-label="Module views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'read'}
          onClick={() => setTab('read')}
          className="ap-tab"
        >
          Read
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'reviewer'}
          onClick={() => setTab('reviewer')}
          className="ap-tab"
        >
          Reviewer
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'cards'}
          onClick={() => setTab('cards')}
          className="ap-tab inline-flex items-center gap-1.5"
        >
          Cards <span className="num text-[0.75rem]">{moduleCards.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'practice'}
          onClick={() => setTab('practice')}
          className="ap-tab"
        >
          Practice
        </button>
      </div>

      <PomodoroTimer />

      <button type="button" disabled={isParsing} onClick={handleGenerateReviewer} className="ap-btn">
        <ListFilter className="h-4 w-4" />
        Generate reviewer
      </button>
    </>
  );

  return (
    <AppShell header={header} onSearchOpen={() => setSearchOpen(true)} focusMode={focusMode && tab === 'read'}>
      {toast && (
        <div role="status" className="no-print mx-auto mt-3 w-full max-w-[1040px] px-4 sm:px-8">
          <div className="rounded-[9px] bg-[var(--navy)] px-4 py-2 text-[0.84rem] text-white">
            {toast}
          </div>
        </div>
      )}

      {isParsing ? (
        <main className="mx-auto max-w-[640px] px-4 py-12">
          <div className="ap-sheet space-y-3 p-8">
            <div className="h-5 w-48 animate-pulse rounded bg-[var(--ground)]" />
            <div className="h-4 w-full animate-pulse rounded bg-[var(--ground)]" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-[var(--ground)]" />
            <p className="pt-2 text-[0.84rem] text-[var(--mute)]">
              Loading {module.file_type.toUpperCase()} module…
            </p>
          </div>
        </main>
      ) : (
        <>
          {tab === 'read' && (
            <UnifiedReader
              module={module}
              currentPageIndex={currentPage}
              onChangePage={setCurrentPage}
              pageReviewerItems={pageReviewers}
              pageCards={pageCards}
              glossary={moduleGlossary}
              onPruneReviewer={(id) => {
                pruneReviewerItem(id);
                showToast('Pruned reviewer line.');
              }}
              onDeleteCard={(id) => {
                deleteCard(id);
                showToast('Removed flashcard.');
              }}
              onAddToDeck={(sel) => setCardModalState({ open: true, data: sel })}
              onAddToReviewer={(sel) => {
                addReviewerLine({
                  moduleId: module.id,
                  pageNumber: sel.pageNumber,
                  text: sel.text,
                  anchor: sel.anchor,
                });
                showToast(`Added highlighted line to reviewer (p. ${sel.pageNumber}).`);
              }}
              onOpenPrint={() => setPrintOpen(true)}
              focusMode={focusMode}
              onToggleFocus={() => setFocusMode((f) => !f)}
              focusTimer={<PomodoroTimer />}
            />
          )}

          {tab === 'reviewer' && (
            <DraftReviewerEditor
              module={module}
              items={moduleReviewers}
              glossary={moduleGlossary}
              onPrune={pruneReviewerItem}
              onAddManual={({ text, pageNumber, anchor }) => {
                addReviewerLine({ moduleId: module.id, pageNumber, text, anchor });
                showToast(`Added note for p. ${pageNumber}.`);
              }}
              onRegenerate={handleGenerateReviewer}
              onJumpToPage={jumpToPage}
              onOpenPrint={() => setPrintOpen(true)}
            />
          )}

          {tab === 'cards' && (
            <DeckList
              decks={moduleDecks}
              cards={moduleCards}
              onAddCard={(preset) => setCardModalState({ open: true, data: preset })}
              onEditCard={(card) =>
                setCardModalState({
                  open: true,
                  data: {
                    id: card.id,
                    front: card.front,
                    back: card.back,
                    pageNumber: card.page_number,
                    deckId: card.deck_id,
                  },
                })
              }
              onDeleteCard={deleteCard}
              onRunRegexExtract={() => runRegexExtractor(module.id)}
              onJumpToPage={jumpToPage}
              onOpenPrint={() => setPrintOpen(true)}
            />
          )}

          {tab === 'practice' && (
            <StudyGames cards={moduleCards} onRate={rateCard} onJumpToPage={jumpToPage} />
          )}
        </>
      )}

      <CardEditorModal
        open={cardModalState.open}
        onClose={() => setCardModalState({ open: false, data: null })}
        initialData={cardModalState.data}
        pages={module.pages || []}
        decks={moduleDecks}
        onSave={handleSaveCard}
      />

      <PrintableCheatSheet
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        module={module}
        room={room}
        cards={moduleCards}
        glossary={moduleGlossary}
      />

      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Search module pages"
        subtitle="Find keywords across this module and jump straight to the matching page."
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--mute)]" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search keywords across this module…"
              aria-label="Search module text"
              className="ap-input pl-9"
            />
          </div>

          {query.trim() === '' ? (
            <p className="text-[0.84rem] text-[var(--mute)]">
              Type any keyword from {module.title} to jump directly to its page.
            </p>
          ) : searchHits.length === 0 ? (
            <p className="text-[0.84rem] text-[var(--mute)]">No passages matched “{query}”.</p>
          ) : (
            <div className="space-y-2">
              {searchHits.map((hit) => (
                <button
                  key={hit.page}
                  type="button"
                  onClick={() => jumpToPage(hit.page)}
                  className="w-full rounded-[9px] border border-[var(--rule)] bg-[#FAFBFD] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--navy)] hover:bg-white"
                >
                  <div className="flex items-center justify-between text-[0.78rem]">
                    <strong className="font-semibold text-[var(--ink)]">{hit.heading}</strong>
                    <span className="num text-[var(--navy)]">p. {hit.page}</span>
                  </div>
                  <p className="mt-1 text-[0.82rem] text-[var(--mute)]">{hit.snippet}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </AppShell>
  );
}
