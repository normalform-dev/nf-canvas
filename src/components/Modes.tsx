import { useReactFlow } from "@xyflow/react";
import { useEffect, useRef, useState } from "react";

export type Mode = "select" | "hand";

const MODE_KEY = "nf-canvas.mode";
const LOCK_KEY = "nf-canvas.locked";

const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
};

/**
 * The canvas's interaction mode, as in Excalidraw: V or 1 selects, H or 2 is the hand, holding Space is the hand
 * until it is released, and Q locks the layout. Keys typed into a field never switch modes.
 */
export function useModes() {
  const [mode, setModeState] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) === "hand" ? "hand" : "select"));
  const [locked, setLockedState] = useState(() => localStorage.getItem(LOCK_KEY) === "1");
  const [spaceHeld, setSpaceHeld] = useState(false);

  const setMode = (m: Mode) => { setModeState(m); localStorage.setItem(MODE_KEY, m); };
  const setLocked = (l: boolean) => { setLockedState(l); localStorage.setItem(LOCK_KEY, l ? "1" : "0"); };
  const lockedRef = useRef(locked);
  lockedRef.current = locked;

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "v" || k === "1") setMode("select");
      else if (k === "h" || k === "2") setMode("hand");
      else if (k === "q") setLocked(!lockedRef.current);
      else if (e.code === "Space") { e.preventDefault(); if (!e.repeat) setSpaceHeld(true); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") setSpaceHeld(false); };
    const blur = () => setSpaceHeld(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);

  return { mode, setMode, locked, setLocked, hand: mode === "hand" || spaceHeld };
}

export function ModeBar({ mode, setMode, locked, setLocked }: ReturnType<typeof useModes>) {
  return (
    <div className="modebar" role="toolbar" aria-label="Canvas tools">
      <button className={locked ? "on" : ""} onClick={() => setLocked(!locked)} title={locked ? "Unlock the layout (Q)" : "Lock the layout: no moving, resizing or deleting (Q)"} aria-pressed={locked} aria-label="Lock the layout" aria-keyshortcuts="Q">
        {locked ? <LockIcon /> : <UnlockIcon />}
        <kbd aria-hidden="true">Q</kbd>
      </button>
      <span className="sep" />
      <button className={mode === "hand" ? "on" : ""} onClick={() => setMode("hand")} title="Hand: drag anywhere to pan (H, or hold Space)" aria-pressed={mode === "hand"} aria-label="Hand tool" aria-keyshortcuts="H">
        <HandIcon />
        <kbd aria-hidden="true">H</kbd>
      </button>
      <button className={mode === "select" ? "on" : ""} onClick={() => setMode("select")} title="Selection: select, move and resize widgets (V)" aria-pressed={mode === "select"} aria-label="Selection tool" aria-keyshortcuts="V">
        <PointerIcon />
        <kbd aria-hidden="true">V</kbd>
      </button>
    </div>
  );
}

/**
 * Lies over the whole canvas while the hand is active, so a drag pans and the wheel zooms wherever the pointer is,
 * on a widget or a chart included, and nothing underneath reacts.
 */
export function HandLayer() {
  const flow = useReactFlow();
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [grabbing, setGrabbing] = useState(false);

  return (
    <div
      className={`hand-layer${grabbing ? " grabbing" : ""}`}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY };
        setGrabbing(true);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const vp = flow.getViewport();
        flow.setViewport({ x: vp.x + e.clientX - drag.current.x, y: vp.y + e.clientY - drag.current.y, zoom: vp.zoom });
        drag.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={() => { drag.current = null; setGrabbing(false); }}
      onPointerCancel={() => { drag.current = null; setGrabbing(false); }}
      onWheel={(e) => {
        // Scrolling pans, as it does in selection mode. A pinch arrives as a wheel event with ctrlKey set, and ⌘ or Ctrl
        // with scroll zoom too, around the pointer so the point under it stays put.
        const vp = flow.getViewport();
        if (!e.ctrlKey && !e.metaKey) {
          const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
          const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
          flow.setViewport({ x: vp.x - dx, y: vp.y - dy, zoom: vp.zoom });
          return;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const px = e.clientX - rect.left, py = e.clientY - rect.top;
        const zoom = Math.min(2.5, Math.max(0.1, vp.zoom * Math.exp(-e.deltaY * 0.01)));
        const k = zoom / vp.zoom;
        flow.setViewport({ x: px - (px - vp.x) * k, y: py - (py - vp.y) * k, zoom });
      }}
    />
  );
}

const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const LockIcon = () => <Svg><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></Svg>;
const UnlockIcon = () => <Svg><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 7.5-2" /></Svg>;
const HandIcon = () => (
  <Svg>
    <path d="M18 11V6a2 2 0 0 0-4 0v5" /><path d="M14 10V4a2 2 0 0 0-4 0v6" /><path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
    <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
  </Svg>
);
const PointerIcon = () => <Svg><path d="M4 4l7.07 17 2.51-7.39L21 11.07z" /></Svg>;
