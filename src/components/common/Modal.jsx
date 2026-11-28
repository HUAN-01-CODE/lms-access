import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Native <dialog> modal following modern-web-guidance:
 * - Uses showModal() (no role="dialog", no aria-modal, no manual focus trap, no body scroll lock)
 * - Uses closedby="any" + pointer-bounds fallback when closedBy is unsupported (Safari)
 * - Resets dialog.returnValue on close
 */
export function Modal({ open, onClose, title, subtitle, closedBy = 'any', children }) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose?.();
    };

    dialog.addEventListener('close', handleClose);

    // Light-dismiss fallback when closedby="any" isn't supported natively
    let removeOutsideListeners = null;
    if (closedBy === 'any' && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e) => {
        if (pressedOutside && isOutside(e)) dialog.close();
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      removeOutsideListeners = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      removeOutsideListeners?.();
    };
  }, [onClose, closedBy]);

  return (
    <dialog
      ref={dialogRef}
      className="ap-dialog"
      aria-labelledby={titleId}
      {...{ closedby: closedBy }}
    >
      <div className="flex items-start justify-between gap-4 border-b border-[var(--rule)] px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id={titleId} className="text-[1.02rem] font-semibold text-[var(--ink)]">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 text-[0.84rem] text-[var(--mute)]">{subtitle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close dialog"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--mute)] transition-colors hover:bg-[var(--ground)] hover:text-[var(--ink)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">{children}</div>
    </dialog>
  );
}
