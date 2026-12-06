import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  PanOnScrollMode,
  ReactFlow,
  ReactFlowProvider,
  type Viewport,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CloseIcon } from "./components/Icon";
import { Inspector } from "./components/Inspector";
import { PanelResizer, usePanelWidth } from "./components/PanelResizer";
import { Select } from "./components/Select";
import { HandLayer, ModeBar, useModes } from "./components/Modes";
import { WidgetNode, type WidgetNodeType } from "./components/WidgetNode";
import { deleteWidget, duplicateWidget, loadBoard, patchWidget, subscribe } from "./lib/api";
import { ActionsContext, type BoardActions } from "./lib/model";
import type { ChartConfig, Widget } from "./types";

const nodeTypes = { widget: WidgetNode };
const VIEWPORT_KEY = "nf-canvas.viewport";
const THEME_KEY = "nf-canvas.theme";
const FOCUS_KEY = "nf-canvas.focus-on-select";
type Theme = "system" | "light" | "dark";

const toNode = (w: Widget, selected = false): WidgetNodeType => ({
  id: w.id,
  type: "widget",
  position: w.position,
  width: w.size.width,
  height: w.size.height,
  data: { widget: w },
  dragHandle: ".widget-drag",
  ariaLabel: `Widget: ${w.title}. Enter selects it`,
  selected,
});

export default function App() {
  return (
    <ReactFlowProvider>
      <Canvas />
    </ReactFlowProvider>
  );
}

function Canvas() {
  const [nodes, setNodes, onNodesChange] = useNodesState<WidgetNodeType>([]);
  const [loaded, setLoaded] = useState(false);
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(THEME_KEY) as Theme) ?? "system");
  const dark = useDark(theme);
  const modes = useModes();
  const [panelWidth, setPanelWidth] = usePanelWidth();
  // The page behind the app takes the theme too, so no light edge shows in dark mode.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.classList.toggle("light", !dark);
  }, [dark]);
  const [focusOnSelect, setFocusOnSelect] = useState(() => localStorage.getItem(FOCUS_KEY) === "true");
  // A push from the terminal brings its own widget into view, so focusing it again is skipped.
  const skipFocus = useRef<string | null>(null);
  // A mouse press selects a widget before React Flow knows whether it starts a drag, so the fly waits for the release.
  const pointerDown = useRef(false);
  const dragged = useRef(false);
  useEffect(() => {
    const down = () => { pointerDown.current = true; dragged.current = false; };
    const up = () => { pointerDown.current = false; };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);
  const flow = useReactFlow();
  const flowRef = useRef(flow);
  flowRef.current = flow;
  const savedViewport = useRef<Viewport | null>(JSON.parse(localStorage.getItem(VIEWPORT_KEY) ?? "null"));
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  // A deleted widget leaves the board at once but reaches the server only when its undo message ends.
  const trash = useRef<{ nodes: WidgetNodeType[]; timer: ReturnType<typeof setTimeout> } | null>(null);
  const [deletedCount, setDeletedCount] = useState(0);
  const pending = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; patch: Parameters<typeof patchWidget>[1] }>());

  useEffect(() => {
    loadBoard()
      .then((b) => { setNodes(b.widgets.map((w) => toNode(w))); setLoaded(true); })
      .catch((e) => setError(String(e.message ?? e)));
    return subscribe((e) => {
      if (e.type === "deleted") return setNodes((ns) => ns.filter((n) => n.id !== e.id));
      if (e.type === "created") {
        skipFocus.current = e.widget.id;
        setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), toNode(e.widget, true)]);
        // Bring a new widget into view, so a push from the terminal shows up where you are looking.
        const { x, y } = e.widget.position;
        const f = flowRef.current;
        f.setCenter(x + e.widget.size.width / 2, y + e.widget.size.height / 2, { zoom: Math.max(f.getZoom(), 0.8), duration: motion(600) });
        return;
      }
      if (!e.own) setNodes((ns) => ns.map((n) => (n.id === e.widget.id ? toNode(e.widget, n.selected) : n)));
    }, setLive);
  }, [setNodes]);

  // Writes a widget change to the board shortly after the last edit, so dragging a color picker sends one request.
  // Changes that arrive before the write merge into it, so a quick move after a config edit loses neither.
  const save = useCallback((id: string, patch: Parameters<typeof patchWidget>[1], delay = 250) => {
    const prev = pending.current.get(id);
    if (prev) clearTimeout(prev.timer);
    const merged = { ...prev?.patch, ...patch };
    const timer = setTimeout(() => {
      pending.current.delete(id);
      patchWidget(id, merged).then(
        () => setError(null),
        (e) => {
          setError(`Not saved: ${String(e.message ?? e)} The widget shows its saved setting again.`);
          // Put back what the board holds, so the screen never shows a setting that was refused.
          loadBoard().then((b) => {
            const saved = b.widgets.find((w) => w.id === id);
            if (saved) setNodes((ns) => ns.map((n) => (n.id === id ? toNode(saved, n.selected) : n)));
          }, () => {});
        },
      );
    }, delay);
    pending.current.set(id, { timer, patch: merged });
  }, []);

  // Sends the deletes that are waiting, and ends their undo message.
  const emptyTrash = useCallback(() => {
    const t = trash.current;
    if (!t) return;
    clearTimeout(t.timer);
    trash.current = null;
    setDeletedCount(0);
    t.nodes.forEach((n) => void deleteWidget(n.id));
  }, []);
  const throwAway = useCallback((removed: WidgetNodeType[]) => {
    if (!removed.length) return;
    emptyTrash();
    trash.current = { nodes: removed, timer: setTimeout(emptyTrash, 6000) };
    setDeletedCount(removed.length);
  }, [emptyTrash]);
  const undoDelete = useCallback(() => {
    const t = trash.current;
    if (!t) return;
    clearTimeout(t.timer);
    trash.current = null;
    setDeletedCount(0);
    setNodes((ns) => [...ns, ...t.nodes.filter((r) => !ns.some((n) => n.id === r.id)).map((n) => ({ ...n, selected: false }))]);
  }, [setNodes]);
  useEffect(() => {
    // ⌘Z or Ctrl+Z undoes a delete while its message shows, unless the focus is in a text field.
    const onKey = (e: KeyboardEvent) => {
      if (!trash.current || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z" || e.shiftKey) return;
      if ((e.target as HTMLElement).closest?.("input, textarea, [contenteditable=true]")) return;
      e.preventDefault();
      undoDelete();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pagehide", emptyTrash);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pagehide", emptyTrash); };
  }, [undoDelete, emptyTrash]);

  const updateWidget = useCallback((id: string, fn: (w: Widget) => Widget) => {
    let next: Widget | undefined;
    setNodes((ns) => ns.map((n) => (n.id === id ? (next = fn(n.data.widget), { ...n, data: { widget: next } }) : n)));
    return next;
  }, [setNodes]);

  const actions: BoardActions = useMemo(() => ({
    dark,
    locked: modes.locked,
    setConfig(id, config: ChartConfig) {
      updateWidget(id, (w) => ({ ...w, config }));
      save(id, { config });
    },
    setTitle(id, title) {
      updateWidget(id, (w) => ({ ...w, title }));
      save(id, { title }, 0);
    },
    setDescription(id, question) {
      updateWidget(id, (w) => ({ ...w, question: question || undefined }));
      save(id, { question }, 0);
    },
    remove(id) {
      throwAway(nodesRef.current.filter((n) => n.id === id));
      setNodes((ns) => ns.filter((n) => n.id !== id));
    },
    duplicate(id) { void duplicateWidget(id); },
  }), [dark, modes.locked, save, setNodes, updateWidget, throwAway]);

  const selected = nodes.find((n) => n.selected)?.data.widget;
  const selectedCount = nodes.filter((n) => n.selected).length;

  // With focus on select, picking one widget flies the view to it and pulses its outline once.
  useEffect(() => {
    const id = selectedCount === 1 ? selected?.id : undefined;
    if (!focusOnSelect || !id) return;
    if (skipFocus.current === id) { skipFocus.current = null; return; }
    let raf = 0;
    // Two frames, so the canvas has its new width once the settings panel opens beside it.
    const fly = () => {
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => {
          const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
          void flowRef.current
            .fitView({ nodes: [{ id }], padding: 0.12, maxZoom: 1.25, duration: reduce ? 0 : 650, interpolate: "smooth", ease: easeInOutCubic })
            .then(() => { if (!reduce) pulse(id); });
        });
      });
    };
    // A widget picked up to be moved stays where the person drops it.
    const release = () => { if (!dragged.current) fly(); };
    if (pointerDown.current) window.addEventListener("pointerup", release, { once: true });
    else fly();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointerup", release); };
  }, [focusOnSelect, selected?.id, selectedCount]);

  return (
    <ActionsContext.Provider value={actions}>
      <div className={`app${dark ? " dark" : ""}${modes.hand ? " mode-hand" : ""}`}>
        <main className="canvas">
          <ReactFlow
            nodes={nodes}
            onNodesChange={onNodesChange}
            nodeTypes={nodeTypes}
            forceColorMode={dark ? "dark" : "light"}
            minZoom={0.1}
            maxZoom={2.5}
            defaultViewport={savedViewport.current ?? undefined}
            fitView={!savedViewport.current}
            fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
            onMoveEnd={(_, vp) => localStorage.setItem(VIEWPORT_KEY, JSON.stringify(vp))}
            onNodeDragStart={() => { dragged.current = true; }}
            onNodeDragStop={(_, __, moved) => moved.forEach((n) => {
              const position = { x: Math.round(n.position.x), y: Math.round(n.position.y) };
              updateWidget(n.id, (w) => ({ ...w, position }));
              save(n.id, { position }, 0);
            })}
            onNodesDelete={throwAway}
            // Selection mode: drag the background to select several widgets, pan with the middle or right button.
            // The hand pans through HandLayer, and Space is handled by useModes, so React Flow's own key is off.
            selectionOnDrag={!modes.hand}
            panOnDrag={[1, 2]}
            panActivationKeyCode={null}
            // Scrolling pans, as in Excalidraw and Figma: two fingers on a trackpad move the canvas in any direction,
            // and a mouse wheel moves it up and down (Shift for sideways). Pinch, or ⌘ or Ctrl with scroll, zooms.
            panOnScroll
            panOnScrollMode={PanOnScrollMode.Free}
            zoomOnScroll={false}
            zoomOnPinch
            zoomActivationKeyCode={["Meta", "Control"]}
            elementsSelectable={!modes.hand}
            nodesDraggable={!modes.hand && !modes.locked}
            deleteKeyCode={modes.locked || modes.hand ? null : ["Delete", "Backspace"]}
          >
            <Background variant={BackgroundVariant.Dots} gap={24} size={1.2} />
            <Controls showInteractive={false} />
            {nodes.length > 0 && <MiniMap pannable zoomable nodeBorderRadius={8} ariaLabel="Mini-map of the canvas" />}
          </ReactFlow>
          <ResizeSaver nodes={nodes} onSettled={(id, size, position) => {
            updateWidget(id, (w) => ({ ...w, size, position }));
            save(id, { size, position }, 0);
          }} />

          <div className="toolbar">
            <h1>nf canvas</h1>
            <span className={`status ${live ? "live" : "off"}`} title={live ? "Receiving pushes" : "Not connected to the board server"}>
              {live ? "live" : "offline"}
            </span>
            <span className="muted" aria-live="polite">{loaded ? `${nodes.length} widget${nodes.length === 1 ? "" : "s"}` : error ? "Not loaded" : "Loading…"}</span>
            <button onClick={() => flow.fitView({ padding: 0.2, duration: motion(400), maxZoom: 1 })} disabled={!nodes.length}>Fit all</button>
            <button
              type="button"
              className="toggle"
              aria-pressed={focusOnSelect}
              title="When on, selecting a widget moves the view to centre it"
              onClick={() => { const next = !focusOnSelect; setFocusOnSelect(next); localStorage.setItem(FOCUS_KEY, String(next)); }}
            >
              <span className="switch" aria-hidden="true" />Focus on select
            </button>
            <Select aria-label="Theme" value={theme} onChange={(e) => { setTheme(e.target.value as Theme); localStorage.setItem(THEME_KEY, e.target.value); }}>
              <option value="system">System theme</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </Select>
          </div>

          {modes.hand && <HandLayer />}
          <ModeBar {...modes} />
          {error && (
            <div className="banner error" role="alert">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} aria-label="Dismiss this message"><CloseIcon /></button>
            </div>
          )}
          {loaded && nodes.length === 0 && !deletedCount && <EmptyState />}
          {deletedCount > 0 && (
            <div className="toast" role="status">
              <span>{deletedCount === 1 ? "Widget deleted" : `${deletedCount} widgets deleted`}</span>
              <button type="button" onClick={undoDelete} aria-keyshortcuts="Meta+Z Control+Z">Undo</button>
            </div>
          )}
        </main>
        {selected && (
          <aside className="inspector-dock" aria-label="Widget settings" style={{ "--panel-width": `${panelWidth}px` } as React.CSSProperties}>
            <PanelResizer width={panelWidth} onResize={setPanelWidth} />
            <Inspector key={selected.id} widget={selected} onClose={() => setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n)))} />
          </aside>
        )}
      </div>
    </ActionsContext.Provider>
  );
}

// Watches each node's size and, once a resize stops changing it, saves the new size and position.
function ResizeSaver({ nodes, onSettled }: { nodes: WidgetNodeType[]; onSettled(id: string, size: Widget["size"], pos: Widget["position"]): void }) {
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    for (const n of nodes) {
      const w = n.data.widget;
      const width = n.width ?? w.size.width, height = n.height ?? w.size.height;
      if (Math.round(width) === w.size.width && Math.round(height) === w.size.height) continue;
      clearTimeout(timers.current.get(n.id));
      timers.current.set(n.id, setTimeout(() => {
        timers.current.delete(n.id);
        onSettled(n.id, { width: Math.round(width), height: Math.round(height) }, { x: Math.round(n.position.x), y: Math.round(n.position.y) });
      }, 300));
    }
  }, [nodes, onSettled]);
  return null;
}

function EmptyState() {
  return (
    <div className="empty">
      <h1>Push an nf result to start</h1>
      <p>Every push becomes a widget: an interactive chart, its rows and the run it came from.</p>
      <pre tabIndex={0} aria-label="Example command">{`nf run --script quarterly-spend-trend -q \\
  | nf-canvas push --title "Spend by quarter" \\
      --question "How did spend move quarter over quarter?"`}</pre>
      <p className="muted">Or <code>nf runs show &lt;run id&gt; | nf-canvas push</code> for an earlier run. <code>nf-canvas --help</code> lists every command.</p>
    </div>
  );
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// One soft ring that grows out from the focused widget and fades, so the eye lands on it.
function pulse(id: string) {
  const card = document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"] > :first-child`);
  card?.animate(
    [
      { boxShadow: "0 0 0 0 color-mix(in srgb, var(--accent) 55%, transparent)" },
      { boxShadow: "0 0 0 14px color-mix(in srgb, var(--accent) 0%, transparent)" },
    ],
    { duration: 700, easing: "ease-out" },
  );
}

// Animations of the view last this long, or no time at all when the system asks for reduced motion.
const motion = (ms: number) => (matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms);

function useDark(theme: Theme) {
  const query = "(prefers-color-scheme: dark)";
  const [system, setSystem] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setSystem(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return theme === "dark" || (theme === "system" && system);
}
