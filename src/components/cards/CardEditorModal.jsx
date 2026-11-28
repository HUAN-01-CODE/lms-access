import { useEffect, useState } from 'react';
import { Modal } from '../common/Modal';

export function CardEditorModal({ open, onClose, initialData, pages, decks, onSave }) {
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [pageNumber, setPageNumber] = useState(pages?.[0]?.index || 1);
  const [deckId, setDeckId] = useState('');

  useEffect(() => {
    if (!open) return;
    setFront(initialData?.front || '');
    setBack(initialData?.back || '');
    setPageNumber(initialData?.pageNumber || pages?.[0]?.index || 1);
    const personal = decks.find((d) => !d.is_official);
    setDeckId(initialData?.deckId || personal?.id || decks[0]?.id || '');
  }, [open, initialData, pages, decks]);

  function handleSubmit(e) {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    onSave({
      id: initialData?.id,
      front: front.trim(),
      back: back.trim(),
      pageNumber: Number(pageNumber) || 1,
      deckId,
      anchor: initialData?.anchor || front.trim(),
    });
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initialData?.id ? 'Edit flashcard' : 'Add flashcard to deck'}
      subtitle="Every card stays pinned to its source page for jump-to-source review."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="card-front" className="mb-1 block text-[0.85rem] font-medium">
            Term or question (front)
          </label>
          <input
            id="card-front"
            type="text"
            required
            autoFocus
            value={front}
            onChange={(e) => setFront(e.target.value)}
            placeholder="e.g. Convoy effect"
            className="ap-input"
          />
        </div>

        <div>
          <label htmlFor="card-back" className="mb-1 block text-[0.85rem] font-medium">
            Definition or answer (back)
          </label>
          <textarea
            id="card-back"
            required
            rows={3}
            value={back}
            onChange={(e) => setBack(e.target.value)}
            placeholder="Short processes wait behind one long CPU-bound process."
            className="ap-input resize-y"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="card-page" className="mb-1 block text-[0.85rem] font-medium">
              Source page
            </label>
            <select
              id="card-page"
              value={pageNumber}
              onChange={(e) => setPageNumber(Number(e.target.value))}
              className="ap-input"
            >
              {(pages || []).map((p) => (
                <option key={p.index} value={p.index}>
                  Page {p.index} — {p.section}
                </option>
              ))}
            </select>
          </div>

          {decks.length > 0 && (
            <div>
              <label htmlFor="card-deck" className="mb-1 block text-[0.85rem] font-medium">
                Target deck
              </label>
              <select
                id="card-deck"
                value={deckId}
                onChange={(e) => setDeckId(e.target.value)}
                className="ap-input"
              >
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} {d.is_official ? '(Official)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="ap-btn-ghost">
            Cancel
          </button>
          <button type="submit" className="ap-btn">
            {initialData?.id ? 'Save changes' : 'Save flashcard'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
