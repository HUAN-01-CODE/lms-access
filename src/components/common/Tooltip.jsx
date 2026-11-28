import { cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const OPEN_DELAY_MS = 180;
const CLOSE_DELAY_MS = 100;
const WARM_WINDOW_MS = 350;
const VIEWPORT_PAD = 8;
const GAP = 8;

let lastClosedAt = 0;

function computeTooltipCoords(triggerRect, tipRect, preferredSide) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let side = preferredSide;
  if (side === 'top' && triggerRect.top - tipRect.height - GAP < VIEWPORT_PAD) {
    side = 'bottom';
  } else if (side === 'bottom' && triggerRect.bottom + tipRect.height + GAP > vh - VIEWPORT_PAD) {
    side = 'top';
  } else if (side === 'right' && triggerRect.right + tipRect.width + GAP > vw - VIEWPORT_PAD) {
    side = 'left';
  } else if (side === 'left' && triggerRect.left - tipRect.width - GAP < VIEWPORT_PAD) {
    side = 'right';
  }

  let top = 0;
  let left = 0;

  if (side === 'right') {
    top = triggerRect.top + triggerRect.height / 2 - tipRect.height / 2;
    left = triggerRect.right + GAP;
  } else if (side === 'left') {
    top = triggerRect.top + triggerRect.height / 2 - tipRect.height / 2;
    left = triggerRect.left - tipRect.width - GAP;
  } else if (side === 'bottom') {
    top = triggerRect.bottom + GAP;
    left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
  } else {
    top = triggerRect.top - tipRect.height - GAP;
    left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
  }

  // Clamp inside viewport so tooltips never clip off-screen
  top = Math.min(vh - tipRect.height - VIEWPORT_PAD, Math.max(VIEWPORT_PAD, top));
  left = Math.min(vw - tipRect.width - VIEWPORT_PAD, Math.max(VIEWPORT_PAD, left));

  return { top, left };
}

/**
 * Accessible, WCAG 1.4.13-compliant tooltip:
 * - Instant sweep (0ms delay) when moving between sibling controls
 * - Hoverable (100ms close grace), Escape-dismissible, keyboard focus-triggered
 * - Portaled to document.body so parent overflow-hidden never clips it
 * - Skips duplicate aria-describedby when tooltip text equals trigger aria-label
 */
export function Tooltip({ content, shortcut, side = 'top', className = 'inline-flex', children }) {
  const id = useId();
  const triggerRef = useRef(null);
  const tipRef = useRef(null);
  const openTimerRef = useRef(null);
  const closeTimerRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(null);

  const clearTimers = () => {
    if (openTimerRef.current) clearTimeout(openTimerRef.current);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  };

  useEffect(() => clearTimers, []);

  function scheduleOpen(immediate = false) {
    clearTimers();
    if (!content) return;
    const isWarm = Date.now() - lastClosedAt < WARM_WINDOW_MS;
    const delay = immediate || isWarm ? 0 : OPEN_DELAY_MS;
    if (delay === 0) {
      setOpen(true);
    } else {
      openTimerRef.current = setTimeout(() => setOpen(true), delay);
    }
  }

  function scheduleClose(immediate = false) {
    clearTimers();
    const finish = () => {
      setOpen(false);
      lastClosedAt = Date.now();
    };
    if (immediate) {
      finish();
    } else {
      closeTimerRef.current = setTimeout(finish, CLOSE_DELAY_MS);
    }
  }

  // Measure and clamp tooltip position before paint
  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !tipRef.current) return;
    const update = () => {
      if (!triggerRef.current || !tipRef.current) return;
      setCoords(
        computeTooltipCoords(
          triggerRef.current.getBoundingClientRect(),
          tipRef.current.getBoundingClientRect(),
          side
        )
      );
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open, side, content]);

  // WCAG 1.4.13: dismissible with Escape without moving focus
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') scheduleClose(true);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!content) return children;

  let triggerChild = children;
  if (isValidElement(children)) {
    const existingLabel = (children.props['aria-label'] || '').trim();
    const tipText = typeof content === 'string' ? content.trim() : '';
    const duplicatesName = Boolean(existingLabel && tipText && existingLabel === tipText);
    if (!duplicatesName && !children.props['aria-describedby']) {
      triggerChild = cloneElement(children, {
        'aria-describedby': open ? id : undefined,
      });
    }
  }

  return (
    <span
      ref={triggerRef}
      className={className}
      onMouseEnter={() => scheduleOpen(false)}
      onMouseLeave={() => scheduleClose(false)}
      onFocus={() => scheduleOpen(true)}
      onBlur={() => scheduleClose(true)}
      onPointerDown={() => scheduleClose(true)}
    >
      {triggerChild}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tipRef}
            id={id}
            role="tooltip"
            onMouseEnter={clearTimers}
            onMouseLeave={() => scheduleClose(false)}
            style={
              coords
                ? { top: `${coords.top}px`, left: `${coords.left}px`, visibility: 'visible' }
                : { top: '-9999px', left: '-9999px', visibility: 'hidden' }
            }
            className="ap-tooltip"
          >
            <span>{content}</span>
            {shortcut && <kbd className="ap-tooltip-kbd">{shortcut}</kbd>}
          </div>,
          document.body
        )}
    </span>
  );
}
