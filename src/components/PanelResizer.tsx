import { useCallback, useEffect, useState } from "react";

const KEY = "nf-canvas.inspector-width";
const MIN = 260;
const DEFAULT = 320;
// The panel never takes more than 640px, or more than 60% of the window, so the canvas stays usable.
const max = () => Math.max(MIN, Math.min(640, Math.round(window.innerWidth * 0.6)));
const clamp = (w: number) => Math.min(max(), Math.max(MIN, Math.round(w)));

/** The settings panel's width, which the person sets by dragging its edge and which the browser remembers. */
export function usePanelWidth() {
  const [width, setWidth] = useState(() => clamp(Number(localStorage.getItem(KEY)) || DEFAULT));
  const set = useCallback((w: number) => {
    const next = clamp(w);
    setWidth(next);
    localStorage.setItem(KEY, String(next));
  }, []);
  // A smaller window can make the saved width too wide, so it shrinks with the window.
  useEffect(() => {
    const on = () => setWidth((w) => clamp(w));
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return [width, set] as const;
}

/**
 * The panel's left edge. Dragging it changes the width; with focus, the arrow keys change it by 16px (64px with
 * Shift), Home and End go to the narrowest and widest, and a double-click restores the default.
 */
export function PanelResizer({ width, onResize }: { width: number; onResize(width: number): void }) {
  const [dragging, setDragging] = useState(false);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX, startWidth = width;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    const move = (m: PointerEvent) => onResize(startWidth + (startX - m.clientX));
    const up = () => {
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 64 : 16;
    const next =
      e.key === "ArrowLeft" ? width + step
      : e.key === "ArrowRight" ? width - step
      : e.key === "Home" ? MIN
      : e.key === "End" ? max()
      : null;
    if (next === null) return;
    e.preventDefault();
    onResize(next);
  };

  return (
    <div
      className={`panel-resizer${dragging ? " dragging" : ""}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize widget settings"
      aria-valuemin={MIN}
      aria-valuemax={max()}
      aria-valuenow={width}
      tabIndex={0}
      title="Drag to resize. Double-click to reset"
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onResize(DEFAULT)}
    />
  );
}
