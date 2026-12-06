import { Component, type ReactNode, useMemo } from "react";
export { useRenderer } from "../lib/renderers";
import { useRenderer } from "../lib/renderers";
import { type Json, type Props, type WidgetDefinition, type WidgetProps, themeFor, useElementSize } from "../sdk";
import type { Dataset } from "../lib/datasets";
import type { Widget } from "../types";
import { useActions } from "../lib/model";

interface Common {
  widget: Widget;
  datasets: Dataset[];
  dataset: Dataset | undefined;
  selected: boolean;
}

/** Builds the props a custom widget receives, and the functions that save its props and highlight. */
function useWidgetProps(def: WidgetDefinition<any> | undefined, { widget, datasets, dataset, selected }: Common, size: { width: number; height: number }): WidgetProps {
  const actions = useActions();
  const props = useMemo(() => ({ ...(def?.defaults ?? {}), ...(widget.config.props ?? {}) }) as Props, [def, widget.config.props]);
  const highlight = useMemo(() => new Set(widget.config.highlight ?? []), [widget.config.highlight]);
  // One theme object per mode, so a widget that memoizes on theme does not rebuild on every render.
  const theme = useMemo(() => themeFor(actions.dark), [actions.dark]);
  return {
    widget: {
      id: widget.id,
      title: widget.title,
      description: widget.question,
      runId: widget.provenance.runId,
      script: widget.provenance.script,
      warnings: widget.provenance.warnings ?? [],
    },
    result: widget.result,
    datasets,
    dataset,
    props,
    setProps(patch) {
      const next: Record<string, Json> = { ...((widget.config.props ?? {}) as Record<string, Json>) };
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined) delete next[k];
        else next[k] = v as Json;
      }
      actions.setConfig(widget.id, { ...widget.config, props: next });
    },
    highlight,
    setHighlight(values) { actions.setConfig(widget.id, { ...widget.config, highlight: [...new Set(values.map(String))] }); },
    toggleHighlight(value) {
      const next = new Set(highlight);
      const v = String(value);
      next.has(v) ? next.delete(v) : next.add(v);
      actions.setConfig(widget.id, { ...widget.config, highlight: [...next] });
    },
    setTitle(title) { if (title.trim()) actions.setTitle(widget.id, title.trim()); },
    setDescription(description) { actions.setDescription(widget.id, description.trim()); },
    theme,
    size,
    selected,
    locked: actions.locked,
  };
}

/** Renders a widget's custom renderer in its chart area. */
export function CustomWidget(p: Common & { renderer: string }) {
  const loaded = useRenderer(p.renderer);
  const [ref, size] = useElementSize<HTMLDivElement>();
  const def = loaded.state === "ready" ? loaded.def : undefined;
  const props = useWidgetProps(def, p, size);
  return (
    <div ref={ref} className="custom-widget nopan">
      {loaded.state === "loading" && <div className="custom-status">Loading {p.renderer}…</div>}
      {loaded.state === "error" && <RendererError name={p.renderer} message={loaded.message} />}
      {def && size.width > 0 && (
        <Boundary key={`${p.renderer}:${p.widget.id}`} name={p.renderer} resetKey={def}>
          <Render def={def} props={props} />
        </Boundary>
      )}
    </div>
  );
}

/** Renders a renderer's settings in the inspector, if it has any. */
export function CustomSettings(p: Common & { renderer: string }) {
  const loaded = useRenderer(p.renderer);
  const def = loaded.state === "ready" ? loaded.def : undefined;
  const props = useWidgetProps(def, p, { width: 0, height: 0 });
  if (!def?.settings) return null;
  return (
    <Boundary name={`${p.renderer} settings`} resetKey={def}>
      <Render def={def} props={props} settings />
    </Boundary>
  );
}

// The component is called as a component, not a function, so it can use hooks.
function Render({ def, props, settings }: { def: WidgetDefinition<any>; props: WidgetProps; settings?: boolean }) {
  const C = (settings ? def.settings : def.component) as (p: WidgetProps) => ReactNode;
  return <C {...props} />;
}

function RendererError({ name, message }: { name: string; message: string }) {
  return (
    <div className="custom-error nowheel">
      <b>The custom widget "{name}" failed</b>
      <pre>{message}</pre>
      <p>Fix <code>{name}.tsx</code> in <code>~/.nf-canvas/widgets</code>; the widget reloads when the file is saved. <code>nf-canvas set {"<id>"} --renderer none</code> returns to the built-in chart.</p>
    </div>
  );
}

// Keeps an error in one widget's code from taking down the canvas, and tries again when the module reloads.
class Boundary extends Component<{ name: string; resetKey: unknown; children: ReactNode }, { error: Error | null; key: unknown }> {
  state = { error: null as Error | null, key: this.props.resetKey };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  static getDerivedStateFromProps(props: { resetKey: unknown }, state: { key: unknown }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }
  componentDidCatch(error: Error) {
    console.error(`[nf-canvas] custom widget ${this.props.name} threw`, error);
  }
  render() {
    if (this.state.error) return <RendererError name={this.props.name} message={`${this.state.error.name}: ${this.state.error.message}`} />;
    return this.props.children;
  }
}
