import { Printer } from 'lucide-react';
import { Modal } from '../common/Modal';

export function PrintableCheatSheet({ open, onClose, module, room, cards, glossary }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Printable 2-Column Cheat Sheet"
      subtitle={`${room?.code || ''} · ${module?.title || ''}`}
    >
      <div className="print-sheet space-y-4">
        <div className="no-print flex items-center justify-between rounded-[9px] bg-[var(--ground)] px-3.5 py-2.5 text-[0.84rem]">
          <span className="text-[var(--mute)]">
            Formatted cleanly for letter/A4 offline study.
          </span>
          <button type="button" onClick={() => window.print()} className="ap-btn py-1.5">
            <Printer className="h-4 w-4" />
            Print now
          </button>
        </div>

        <div className="rounded-lg border border-[var(--rule)] bg-white p-4">
          <div className="mb-3 flex items-baseline justify-between border-b border-[var(--rule)] pb-2">
            <h3 className="font-serif-doc text-[1.08rem] font-semibold">{module?.title}</h3>
            <span className="num text-[var(--mute)]">{room?.code}</span>
          </div>

          <div className="grid grid-cols-1 gap-x-5 gap-y-2.5 sm:grid-cols-2">
            {cards.map((c) => (
              <div key={c.id} className="border-b border-[var(--rule)] pb-2 text-[0.84rem]">
                <div className="flex items-baseline justify-between gap-2">
                  <strong className="font-semibold text-[var(--ink)]">{c.front}</strong>
                  <span className="num text-[0.7rem] text-[var(--mute)]">p. {c.page_number}</span>
                </div>
                <p className="mt-0.5 text-[var(--mute)]">{c.back}</p>
              </div>
            ))}
            {glossary.map((g) => (
              <div key={g.term} className="border-b border-[var(--rule)] pb-2 text-[0.84rem]">
                <div className="flex items-baseline justify-between gap-2">
                  <strong className="font-semibold text-[var(--ink)]">{g.term}</strong>
                  {g.page_number && (
                    <span className="num text-[0.7rem] text-[var(--mute)]">p. {g.page_number}</span>
                  )}
                </div>
                <p className="mt-0.5 text-[var(--mute)]">{g.definition}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
