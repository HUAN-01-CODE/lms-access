import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Flame,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Trees,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { Tooltip } from './Tooltip';

const STORAGE_KEY = 'access_plus_pomodoro_v1';
const DEFAULT_TITLE = 'Access+ — Study Engine & LMS';
const RING_RADIUS = 11;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const PRESETS = [
  { label: '25/5', focus: 25, break: 5 },
  { label: '50/10', focus: 50, break: 10 },
  { label: '15/3', focus: 15, break: 3 },
];

const THEMES = {
  classic: {
    id: 'classic',
    label: 'Classic',
    icon: Flame,
    pillBg: '#FFFFFF',
    pillBorder: 'var(--rule)',
    ink: 'var(--ink)',
    mute: 'var(--mute)',
    focusColor: '#D2452E',
    focusTrack: '#F2D7D1',
    focusBadgeBg: '#FBE4DF',
    focusBadgeInk: '#8E2514',
    breakColor: '#1F7A4D',
    breakTrack: '#D4EEDF',
    breakBadgeBg: '#E1F5EB',
    breakBadgeInk: '#155937',
  },
  forest: {
    id: 'forest',
    label: 'Forest',
    icon: Trees,
    pillBg: '#EEF5F0',
    pillBorder: '#B7D3C0',
    ink: '#163022',
    mute: '#3E634D',
    focusColor: '#2D6A4F',
    focusTrack: '#C7E2D2',
    focusBadgeBg: '#D8EDE0',
    focusBadgeInk: '#1B4332',
    breakColor: '#40916C',
    breakTrack: '#CFEAD9',
    breakBadgeBg: '#DDF4E6',
    breakBadgeInk: '#1B4332',
  },
  ocean: {
    id: 'ocean',
    label: 'Ocean',
    icon: Waves,
    pillBg: '#EDF4FA',
    pillBorder: '#B6CFE4',
    ink: '#132A42',
    mute: '#3B5F82',
    focusColor: '#1D4E89',
    focusTrack: '#C5DBEE',
    focusBadgeBg: '#D7E8F7',
    focusBadgeInk: '#12355E',
    breakColor: '#2A9D8F',
    breakTrack: '#C4E7E2',
    breakBadgeBg: '#D8F1EE',
    breakBadgeInk: '#165B53',
  },
};

function clampInt(val, min, max, fallback) {
  const n = Number.parseInt(val, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function loadTimerState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const focusMins = clampInt(parsed.focusMins, 1, 120, 25);
    const breakMins = clampInt(parsed.breakMins, 1, 60, 5);
    const mode = parsed.mode === 'break' ? 'break' : 'focus';
    const theme = THEMES[parsed.theme] ? parsed.theme : 'classic';
    const muted = Boolean(parsed.muted);
    let sessionsCompleted = clampInt(parsed.sessionsCompleted, 0, 99, 0);
    let running = Boolean(parsed.running);
    let endTime = typeof parsed.endTime === 'number' ? parsed.endTime : null;
    const defaultSecs = (mode === 'focus' ? focusMins : breakMins) * 60;
    let secondsLeft = clampInt(parsed.secondsLeft, 1, 7200, defaultSecs);

    if (running && endTime) {
      const rem = Math.ceil((endTime - Date.now()) / 1000);
      if (rem > 0) {
        secondsLeft = rem;
      } else {
        if (mode === 'focus') sessionsCompleted += 1;
        const nextMode = mode === 'focus' ? 'break' : 'focus';
        running = false;
        endTime = null;
        secondsLeft = (nextMode === 'focus' ? focusMins : breakMins) * 60;
        return {
          mode: nextMode,
          running,
          endTime,
          secondsLeft,
          focusMins,
          breakMins,
          sessionsCompleted,
          theme,
          muted,
        };
      }
    } else {
      running = false;
      endTime = null;
    }

    return {
      mode,
      running,
      endTime,
      secondsLeft,
      focusMins,
      breakMins,
      sessionsCompleted,
      theme,
      muted,
    };
  } catch {
    return null;
  }
}

function playChime(isFocusDone = true) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = isFocusDone ? [587.33, 880] : [659.25, 523.25];

    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.18;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.56);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 950);
  } catch {
    // Ignore audio autoplay blocks
  }
}

export function PomodoroTimer() {
  const [initial] = useState(loadTimerState);

  const [mode, setMode] = useState(initial?.mode ?? 'focus');
  const [focusMins, setFocusMins] = useState(initial?.focusMins ?? 25);
  const [breakMins, setBreakMins] = useState(initial?.breakMins ?? 5);
  const [secondsLeft, setSecondsLeft] = useState(
    initial?.secondsLeft ?? (initial?.focusMins ?? 25) * 60
  );
  const [running, setRunning] = useState(initial?.running ?? false);
  const [endTime, setEndTime] = useState(initial?.endTime ?? null);
  const [sessionsCompleted, setSessionsCompleted] = useState(initial?.sessionsCompleted ?? 0);
  const [themeKey, setThemeKey] = useState(initial?.theme ?? 'classic');
  const [muted, setMuted] = useState(initial?.muted ?? false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [alignLeft, setAlignLeft] = useState(true);

  const wrapperRef = useRef(null);
  const theme = THEMES[themeKey] || THEMES.classic;
  const total = (mode === 'focus' ? focusMins : breakMins) * 60;
  const progress = Math.min(1, Math.max(0, (total - secondsLeft) / Math.max(1, total)));
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          mode,
          running,
          endTime,
          secondsLeft,
          focusMins,
          breakMins,
          sessionsCompleted,
          theme: themeKey,
          muted,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [mode, running, endTime, secondsLeft, focusMins, breakMins, sessionsCompleted, themeKey, muted]);

  useEffect(() => {
    if (!running || !endTime) return;

    const tick = () => {
      const rem = Math.ceil((endTime - Date.now()) / 1000);
      if (rem > 0) {
        setSecondsLeft(rem);
        return;
      }

      const finishedFocus = mode === 'focus';
      if (!muted) playChime(finishedFocus);
      if (finishedFocus) setSessionsCompleted((c) => c + 1);

      const nextMode = finishedFocus ? 'break' : 'focus';
      const nextSecs = (nextMode === 'focus' ? focusMins : breakMins) * 60;
      setMode(nextMode);
      setSecondsLeft(nextSecs);
      setEndTime(Date.now() + nextSecs * 1000);
    };

    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [running, endTime, mode, focusMins, breakMins, muted]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  useEffect(() => {
    if (!running) {
      document.title = DEFAULT_TITLE;
      return;
    }
    document.title = `${mins}:${secs} · ${mode === 'focus' ? 'Focus' : 'Break'} — Access+`;
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [running, mins, secs, mode]);

  useEffect(() => {
    if (!panelOpen) return;
    function onPointerDown(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setPanelOpen(false);
      }
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') setPanelOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [panelOpen]);

  function togglePanel() {
    if (!panelOpen && wrapperRef.current) {
      const rect = wrapperRef.current.getBoundingClientRect();
      // Open rightward (left-0) when near the left sidebar so it never obstructs the rail
      setAlignLeft(rect.left + 330 < window.innerWidth);
    }
    setPanelOpen((o) => !o);
  }

  function togglePlay() {
    if (running) {
      const rem = endTime ? Math.max(1, Math.ceil((endTime - Date.now()) / 1000)) : secondsLeft;
      setSecondsLeft(rem);
      setRunning(false);
      setEndTime(null);
    } else {
      const startSecs = secondsLeft > 0 ? secondsLeft : total;
      setEndTime(Date.now() + startSecs * 1000);
      setRunning(true);
    }
  }

  function switchMode(nextMode) {
    const target = nextMode || (mode === 'focus' ? 'break' : 'focus');
    const nextSecs = (target === 'focus' ? focusMins : breakMins) * 60;
    setMode(target);
    setSecondsLeft(nextSecs);
    setRunning(false);
    setEndTime(null);
  }

  function reset() {
    setRunning(false);
    setEndTime(null);
    setSecondsLeft((mode === 'focus' ? focusMins : breakMins) * 60);
  }

  function applyDurations(nextFocus, nextBreak) {
    const f = clampInt(nextFocus, 1, 120, focusMins);
    const b = clampInt(nextBreak, 1, 60, breakMins);
    setFocusMins(f);
    setBreakMins(b);
    setRunning(false);
    setEndTime(null);
    setSecondsLeft((mode === 'focus' ? f : b) * 60);
  }

  const ringColor = mode === 'focus' ? theme.focusColor : theme.breakColor;
  const ringTrack = mode === 'focus' ? theme.focusTrack : theme.breakTrack;
  const badgeBg = mode === 'focus' ? theme.focusBadgeBg : theme.breakBadgeBg;
  const badgeInk = mode === 'focus' ? theme.focusBadgeInk : theme.breakBadgeInk;
  const ActiveThemeIcon = theme.icon;

  return (
    <div ref={wrapperRef} className="relative inline-flex items-center">
      <div
        className="inline-flex items-center gap-1.5 rounded-full border py-1 pl-1.5 pr-2 text-[0.84rem] transition-colors"
        style={{
          backgroundColor: theme.pillBg,
          borderColor: theme.pillBorder,
          color: theme.ink,
        }}
      >
        <Tooltip content={running ? 'Pause timer' : 'Start timer'} side="bottom">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={running ? 'Pause Pomodoro timer' : 'Start Pomodoro timer'}
            className="relative grid h-[28px] w-[28px] shrink-0 place-items-center rounded-full"
          >
            <svg className="h-[28px] w-[28px] -rotate-90" viewBox="0 0 28 28" aria-hidden="true">
              <circle cx="14" cy="14" r={RING_RADIUS} fill="white" stroke={ringTrack} strokeWidth="3" />
              <circle
                cx="14"
                cy="14"
                r={RING_RADIUS}
                fill="none"
                stroke={ringColor}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
                style={{ transition: 'stroke-dashoffset 350ms ease' }}
              />
            </svg>
            <span className="absolute inset-0 grid place-items-center" style={{ color: theme.ink }}>
              {running ? <Pause className="h-3 w-3" /> : <Play className="ml-0.5 h-3 w-3" />}
            </span>
          </button>
        </Tooltip>

        <Tooltip
          content={`Switch to ${mode === 'focus' ? `${breakMins}m break` : `${focusMins}m focus`}`}
          side="bottom"
        >
          <button
            type="button"
            onClick={() => switchMode()}
            className="flex items-center gap-1.5 rounded-full px-1.5 py-0.5 transition-colors"
          >
            <span className="num font-medium" style={{ color: theme.ink }}>
              {mins}:{secs}
            </span>
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.72rem] font-semibold capitalize"
              style={{ backgroundColor: badgeBg, color: badgeInk }}
            >
              <ActiveThemeIcon className="h-3 w-3" strokeWidth={2} />
              {mode}
            </span>
          </button>
        </Tooltip>

        {sessionsCompleted > 0 && (
          <Tooltip
            content={`${sessionsCompleted} focus session${sessionsCompleted === 1 ? '' : 's'} completed`}
            side="bottom"
            className="hidden sm:inline-flex"
          >
            <span
              className="num inline-flex items-center gap-0.5 px-1 text-[0.72rem] font-semibold"
              style={{ color: ringColor }}
            >
              ● {sessionsCompleted}
            </span>
          </Tooltip>
        )}

        <Tooltip content="Reset timer" side="bottom">
          <button
            type="button"
            onClick={reset}
            aria-label="Reset timer"
            className="grid h-7 w-7 place-items-center rounded-full transition-opacity hover:opacity-80"
            style={{ color: theme.mute }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </Tooltip>

        <Tooltip content="Themes, durations & chime" side="bottom">
          <button
            type="button"
            onClick={togglePanel}
            aria-expanded={panelOpen}
            aria-label="Customize Pomodoro timer"
            className="grid h-7 w-7 place-items-center rounded-full transition-opacity hover:opacity-80"
            style={{ color: panelOpen ? theme.ink : theme.mute }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
        </Tooltip>
      </div>

      {/* Compact 2-row horizontal strip — opens rightward (left-0) when near sidebar */}
      {panelOpen && (
        <div
          role="dialog"
          aria-label="Pomodoro timer settings"
          className={`ap-card absolute top-full z-30 mt-1.5 w-[328px] max-w-[calc(100vw-24px)] border border-[var(--rule)] px-3 py-2.5 text-[0.78rem] shadow-lg ${
            alignLeft ? 'left-0' : 'right-0'
          }`}
        >
          {/* Row 1: Illustrated SVG Theme Pills + Chime Controls */}
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              {Object.values(THEMES).map((t) => {
                const active = themeKey === t.id;
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeKey(t.id)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2 py-1 text-[0.76rem] font-medium transition-colors ${
                      active
                        ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                        : 'border-[var(--rule)] bg-white text-[var(--ink)] hover:bg-[#F7F9FC]'
                    }`}
                  >
                    <span
                      className="grid h-4 w-4 shrink-0 place-items-center rounded-[5px]"
                      style={{ backgroundColor: t.focusBadgeBg, color: t.focusColor }}
                    >
                      <Icon className="h-3 w-3" strokeWidth={2.1} />
                    </span>
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              <Tooltip content={muted ? 'Chime muted (click to unmute)' : 'Chime on (click to mute)'}>
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-pressed={!muted}
                  aria-label={muted ? 'Unmute chime' : 'Mute chime'}
                  className="grid h-7 w-7 place-items-center rounded-[7px] border border-[var(--rule)] bg-white text-[var(--ink)] hover:bg-[#F7F9FC]"
                >
                  {muted ? (
                    <VolumeX className="h-3.5 w-3.5 text-[var(--miss)]" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-[var(--ok)]" />
                  )}
                </button>
              </Tooltip>
              <Tooltip content="Preview chime sound">
                <button
                  type="button"
                  onClick={() => playChime(true)}
                  aria-label="Test chime sound"
                  className="grid h-7 w-7 place-items-center rounded-[7px] border border-[var(--rule)] bg-white text-[var(--mute)] hover:bg-[#F7F9FC] hover:text-[var(--ink)]"
                >
                  <Bell className="h-3.5 w-3.5" />
                </button>
              </Tooltip>
            </div>
          </div>

          {/* Row 2: Presets + Inline Custom Minutes + Session Count */}
          <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-[var(--rule)] pt-2">
            <div className="flex items-center gap-1">
              {PRESETS.map((p) => {
                const active = focusMins === p.focus && breakMins === p.break;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => applyDurations(p.focus, p.break)}
                    className={`num rounded-[7px] border px-1.5 py-0.5 text-[0.71rem] font-medium transition-colors ${
                      active
                        ? 'border-[var(--navy)] bg-[#F0F4FA] text-[var(--navy)]'
                        : 'border-[var(--rule)] bg-white text-[var(--mute)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 text-[0.72rem] text-[var(--mute)]">
              <Tooltip content="Focus minutes (1–120)">
                <input
                  key={`focus-${focusMins}`}
                  type="text"
                  inputMode="numeric"
                  aria-label="Focus minutes"
                  defaultValue={focusMins}
                  onBlur={(e) => applyDurations(e.target.value, breakMins)}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  className="ap-input num w-10 px-1.5 py-0.5 text-center text-[0.74rem]"
                />
              </Tooltip>
              <span>/</span>
              <Tooltip content="Break minutes (1–60)">
                <input
                  key={`break-${breakMins}`}
                  type="text"
                  inputMode="numeric"
                  aria-label="Break minutes"
                  defaultValue={breakMins}
                  onBlur={(e) => applyDurations(focusMins, e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  className="ap-input num w-9 px-1 py-0.5 text-center text-[0.74rem]"
                />
              </Tooltip>
              <span>m</span>
            </div>

            <Tooltip content="Reset completed sessions">
              <button
                type="button"
                onClick={() => setSessionsCompleted(0)}
                className="num shrink-0 text-[0.71rem] text-[var(--mute)] hover:text-[var(--ink)]"
              >
                {sessionsCompleted}✓
              </button>
            </Tooltip>
          </div>
        </div>
      )}
    </div>
  );
}
