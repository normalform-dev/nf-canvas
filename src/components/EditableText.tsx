import { useEffect, useRef, useState } from "react";

interface Props {
  value: string;
  /** Saves the new text. It is called only when the text changed, already trimmed. */
  onCommit(next: string): void;
  /** Shown in place of an empty value. */
  placeholder?: string;
  /** Show the placeholder at all, for example only while the widget is selected. */
  showPlaceholder?: boolean;
  /** Refuse an empty value and keep the old one, as a title must. */
  required?: boolean;
  multiline?: boolean;
  className?: string;
  label: string;
}

/**
 * Text that turns into a field on double-click. Enter or leaving the field saves; Escape cancels. In a multi-line
 * field, Shift+Enter adds a line break. Keys typed here never reach the canvas, so Delete or V edit the text and do
 * not delete the widget or switch tools.
 */
export function EditableText({ value, onCommit, placeholder, showPlaceholder = true, required, multiline, className, label }: Props) {
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false);
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!editing || !field.current) return;
    cancelled.current = false;
    field.current.focus();
    field.current.select();
    if (multiline) autosize(field.current);
  }, [editing, multiline]);

  const finish = () => {
    const el = field.current;
    setEditing(false);
    if (cancelled.current || !el) return;
    const next = el.value.trim();
    if ((required && !next) || next === value) return;
    onCommit(next);
  };

  if (editing) {
    const common = {
      ref: field,
      className: `nodrag nopan nowheel edit-field ${className ?? ""}`,
      defaultValue: value,
      "aria-label": label,
      placeholder,
      onBlur: finish,
      onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        e.stopPropagation();
        if (e.key === "Escape") { cancelled.current = true; (e.target as HTMLElement).blur(); }
        else if (e.key === "Enter" && !(multiline && e.shiftKey)) { e.preventDefault(); (e.target as HTMLElement).blur(); }
      },
    };
    return multiline
      ? <textarea {...common} rows={1} onInput={(e) => autosize(e.currentTarget)} />
      : <input {...common} />;
  }

  const empty = !value;
  if (empty && !(placeholder && showPlaceholder)) return null;
  return (
    <div
      className={`editable ${className ?? ""}${empty ? " placeholder" : ""}`}
      onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}
      title={empty ? `Double-click to add a ${label.toLowerCase()}` : `${value}\n\nDouble-click to edit`}
      role="button"
      tabIndex={0}
      aria-label={empty ? `${label}: ${placeholder}. Press Enter to edit` : `${label}: ${value}. Press Enter to edit`}
      onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) { e.preventDefault(); setEditing(true); } }}
    >
      {empty ? placeholder : value}
    </div>
  );
}

function autosize(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}
