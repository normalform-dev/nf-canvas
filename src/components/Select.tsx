import { Children, isValidElement, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// A drop-down menu drawn by the canvas in its own colours and type, in place of the browser's <select>, whose menu
// the operating system draws. It takes the same <option> children and the same onChange as a <select>, so a widget
// swaps one for the other by changing the tag. The menu follows the ARIA combobox-with-listbox pattern: the arrow
// keys, Home, End, Enter, Space, Escape and typing the start of an option all work as they do in a native menu.

interface Item { value: string; label: string; disabled: boolean }

export interface SelectProps {
  value?: string | number;
  onChange?(e: { target: { value: string } }): void;
  children?: ReactNode;
  disabled?: boolean;
  className?: string;
  title?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}

const text = (n: ReactNode): string =>
  n === null || n === undefined || typeof n === "boolean" ? "" : Array.isArray(n) ? n.map(text).join("") : isValidElement(n) ? text((n.props as { children?: ReactNode }).children) : String(n);

function itemsOf(children: ReactNode): Item[] {
  const out: Item[] = [];
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const p = c.props as { value?: string | number; children?: ReactNode; disabled?: boolean };
    if (c.type === "option") {
      const label = text(p.children);
      out.push({ value: p.value === undefined ? label : String(p.value), label, disabled: !!p.disabled });
    } else if (p.children) out.push(...itemsOf(p.children));
  });
  return out;
}

export function Select({ value, onChange, children, disabled, className, title, ...aria }: SelectProps) {
  const items = itemsOf(children);
  const current = String(value ?? items[0]?.value ?? "");
  const selectedIndex = Math.max(0, items.findIndex((i) => i.value === current));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(selectedIndex);
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const id = useId();

  const pick = (i: number) => {
    const item = items[i];
    if (!item || item.disabled) return;
    setOpen(false);
    button.current?.focus();
    if (item.value !== current) onChange?.({ target: { value: item.value } });
  };
  const move = (from: number, step: number) => {
    for (let i = from + step; i >= 0 && i < items.length; i += step) if (!items[i].disabled) return i;
    return from;
  };
  const show = () => { if (!disabled && items.length) { setActive(selectedIndex); setPlace(null); setOpen(true); } };

  // The menu opens below its button, or above it when there is more room there, and never leaves the window.
  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const r = button.current.getBoundingClientRect();
    const below = innerHeight - r.bottom - 8, above = r.top - 8;
    const width = Math.max(r.width, 160);
    const left = Math.min(Math.max(8, r.left), innerWidth - width - 8);
    setPlace(below >= 200 || below >= above
      ? { left, top: r.bottom + 4, width, maxHeight: Math.min(320, below - 4) }
      : { left, bottom: innerHeight - r.top + 4, width, maxHeight: Math.min(320, above - 4) });
  }, [open]);

  // Focus moves into the menu once it is drawn, which is after its position is measured.
  useEffect(() => { if (open && place) list.current?.focus(); }, [open, place]);

  useEffect(() => {
    if (!open) return;
    // A press outside, or any scroll or resize that would move the button away from its menu, closes it.
    const outside = (e: PointerEvent) => {
      if (!list.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    const away = (e: Event) => { if (!list.current?.contains(e.target as Node)) setOpen(false); };
    const close = () => setOpen(false);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("wheel", away, { capture: true, passive: true });
    document.addEventListener("scroll", away, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("wheel", away, true);
      document.removeEventListener("scroll", away, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, place]);

  const typeahead = (key: string) => {
    const now = Date.now();
    typed.current = { text: (now - typed.current.at < 600 ? typed.current.text : "") + key.toLowerCase(), at: now };
    const start = open ? active : selectedIndex;
    const order = [...items.keys()].map((k) => (start + 1 + k) % items.length);
    const hit = order.find((i) => !items[i].disabled && items[i].label.toLowerCase().startsWith(typed.current.text));
    return hit;
  };

  const onButtonKey = (e: React.KeyboardEvent) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); e.stopPropagation(); show(); return; }
    if (e.key.length === 1 && /\S/.test(e.key)) {
      // Typing on the closed menu chooses the next option that starts with the letters, as a native menu does.
      const hit = typeahead(e.key);
      if (hit !== undefined && items[hit].value !== current) onChange?.({ target: { value: items[hit].value } });
    }
  };

  const onListKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => move(a, 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => move(a, -1)); }
    else if (e.key === "Home") { e.preventDefault(); setActive(move(-1, 1)); }
    else if (e.key === "End") { e.preventDefault(); setActive(move(items.length, -1)); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(active); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); button.current?.focus(); }
    else if (e.key === "Tab") setOpen(false);
    else if (e.key.length === 1 && /\S/.test(e.key)) { const hit = typeahead(e.key); if (hit !== undefined) setActive(hit); }
  };

  // The menu is drawn outside any widget or panel that would clip it, but inside the landmark its button sits in, so
  // a screen reader finds it there, and inside the element that carries the theme, so it takes its colours.
  const host = open ? (button.current?.closest("main, aside") ?? document.querySelector(".app") ?? document.body) : null;

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`nf-select nodrag nopan${className ? ` ${className}` : ""}`}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        disabled={disabled}
        title={title}
        {...aria}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onButtonKey}
      >
        <span className="nf-select-value">{items[selectedIndex]?.label ?? ""}</span>
        <svg className="nf-select-chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
          <path d="M2 3.5l3 3 3-3" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && place && host && createPortal(
        <ul
          ref={list}
          id={`${id}-list`}
          className="nf-select-menu nodrag nopan nowheel"
          role="listbox"
          tabIndex={-1}
          aria-label={aria["aria-label"]}
          aria-labelledby={aria["aria-labelledby"]}
          aria-activedescendant={`${id}-${active}`}
          style={{ left: place.left, top: place.top, bottom: place.bottom, minWidth: place.width, maxHeight: place.maxHeight }}
          onKeyDown={onListKey}
        >
          {items.map((item, i) => (
            <li
              key={`${item.value}-${i}`}
              id={`${id}-${i}`}
              data-i={i}
              role="option"
              aria-selected={i === selectedIndex}
              aria-disabled={item.disabled || undefined}
              className={`${i === active ? "active" : ""}${item.disabled ? " disabled" : ""}`}
              onPointerMove={() => !item.disabled && setActive(i)}
              onClick={() => pick(i)}
            >
              <svg className="nf-select-check" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
                {i === selectedIndex && <path d="M2.5 6.2l2.3 2.3 4.7-5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
              </svg>
              {item.label}
            </li>
          ))}
        </ul>,
        host,
      )}
    </>
  );
}
