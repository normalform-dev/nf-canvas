// Finds the custom widgets in widgets/*.tsx and keeps the list current without a page reload. When a widget file is
// added, removed or edited, Vite runs this module again; the new copy publishes its list through a registry kept on
// window, which outlives the module, and every widget that uses a renderer loads it again.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { WidgetDefinition } from "../sdk";

type Loader = () => Promise<{ default: WidgetDefinition<any> }>;
interface Registry { version: number; loaders: Map<string, Loader>; listeners: Set<() => void> }

// Built-in widgets ship in the app's widgets/ folder; yours live in ~/.nf-canvas/widgets and win on a name clash.
const builtIn = import.meta.glob<{ default: WidgetDefinition<any> }>("/widgets/*.tsx");
const yours = import.meta.glob<{ default: WidgetDefinition<any> }>("@user-widgets/*.tsx");
const modules = { ...builtIn, ...yours };
const nameOf = (path: string) => path.split("/").pop()!.replace(/\.tsx$/, "");

const w = window as unknown as { __nfRenderers?: Registry };
const registry: Registry = (w.__nfRenderers ??= { version: 0, loaders: new Map(), listeners: new Set() });
registry.loaders = new Map(Object.entries(modules).map(([path, load]) => [nameOf(path), load]));
registry.version++;
for (const l of registry.listeners) l();

if (import.meta.hot) import.meta.hot.accept();

const subscribe = (l: () => void) => { registry.listeners.add(l); return () => { registry.listeners.delete(l); }; };
const getVersion = () => registry.version;

/** Renderer names, without files whose name starts with _ (such as shared helpers). Updates as files change. */
export function useRendererNames(): string[] {
  useSyncExternalStore(subscribe, getVersion);
  return [...registry.loaders.keys()].filter((n) => !n.startsWith("_")).sort();
}

export type Loaded =
  | { state: "loading" }
  | { state: "ready"; def: WidgetDefinition<any> }
  | { state: "error"; message: string };

/** Loads a renderer by name, and loads it again whenever a widget file changes. */
export function useRenderer(name: string | undefined): Loaded {
  const version = useSyncExternalStore(subscribe, getVersion);
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  useEffect(() => {
    let live = true;
    if (!name) return;
    const load = registry.loaders.get(name);
    if (!load) {
      const names = [...registry.loaders.keys()].filter((n) => !n.startsWith("_"));
      setLoaded({ state: "error", message: `No custom widget "${name}". Write ~/.nf-canvas/widgets/${name}.tsx, or pick one of: ${names.join(", ") || "(none yet)"}.` });
      return;
    }
    load()
      .then((m) => {
        if (!live) return;
        const def = m.default;
        if (!def || typeof def.component !== "function") {
          setLoaded({ state: "error", message: `widgets/${name}.tsx must default-export defineWidget({ name, description, component }).` });
        } else if (def.name !== name) {
          setLoaded({ state: "error", message: `widgets/${name}.tsx declares name "${def.name}"; the name must equal the file name, "${name}".` });
        } else {
          setLoaded({ state: "ready", def });
        }
      })
      .catch(async (e) => {
        // The browser only says the import failed. The board API compiles the file and has the compiler's message.
        const reported = await fetch("/api/renderers")
          .then((r) => r.json())
          .then((list: { name: string; error?: string }[]) => list.find((r) => r.name === name)?.error)
          .catch(() => undefined);
        if (live) setLoaded({ state: "error", message: reported ?? `widgets/${name}.tsx did not load: ${e?.message ?? e}` });
      });
    return () => { live = false; };
  }, [name, version]);
  return loaded;
}
