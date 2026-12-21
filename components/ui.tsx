"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/** Inline message: info (neutral), success, warning or error. Pass onClose to make it dismissible. */
export function Notice({ tone = "info", children, onClose }: {
  tone?: "info" | "success" | "warning" | "error";
  children: ReactNode;
  onClose?: () => void;
}) {
  const cls = {
    info: "bg-surface-2 text-ink",
    success: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
    warning: "bg-amber-500/12 text-amber-900 dark:text-amber-200",
    error: "bg-rose-500/10 text-rose-800 dark:text-rose-300",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-xl px-4 py-2.5 text-[13px] ${cls}`}>
      <div className="min-w-0 flex-1">{children}</div>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Dismiss" className="-mr-1 rounded-full px-1.5 text-base leading-none opacity-50 hover:opacity-100">
          ×
        </button>
      )}
    </div>
  );
}

/** Thin progress bar with a label, count and optional Stop button. */
export function ProgressBar({ label, done, total, onStop, compact = false }: {
  label: string;
  done: number;
  total: number;
  onStop?: () => void;
  compact?: boolean;
}) {
  const pct = Math.min(100, (done / Math.max(total, 1)) * 100);
  return (
    <div className={compact ? "flex items-center gap-2" : "card flex items-center gap-4 px-5 py-3.5"}>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <span className="truncate font-medium">{label}</span>
          <span className="shrink-0 tabular-nums text-ink-2">{done.toLocaleString()} / {total.toLocaleString()}</span>
        </div>
        <div className={`${compact ? "w-40" : ""} h-1 overflow-hidden rounded-full bg-surface-2`}>
          <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>
      {onStop && <button type="button" className="btn" onClick={onStop}>Stop</button>}
    </div>
  );
}

/** Segmented control (single choice). */
export function Segmented<T extends string>({ value, onChange, options, label }: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; title?: string }[];
  label?: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} title={o.title}
          className="segment" onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Pill toggle used for multi-select filters. */
export function Chip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} title={title} className="chip">
      {children}
    </button>
  );
}

/** Closes a popover on outside click and on Escape. */
export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

/**
 * Button + popover menu. `children` receives a close() callback.
 * Closes on outside click / Escape.
 */
export function Menu({ label, children, buttonClass = "btn", disabled, title, width = "w-64", align = "right" }: {
  label: ReactNode;
  children: (close: () => void) => ReactNode;
  buttonClass?: string;
  disabled?: boolean;
  title?: string;
  width?: string;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss(open, close);
  return (
    <div className="relative" ref={ref}>
      <button type="button" className={buttonClass} disabled={disabled} title={title} aria-expanded={open}
        onClick={() => setOpen((v) => !v)}>
        {label}
        <Chevron open={open} />
      </button>
      {open && (
        <div className={`popover absolute ${align === "right" ? "right-0" : "left-0"} z-40 mt-2 ${width} p-1.5`}>
          {children(close)}
        </div>
      )}
    </div>
  );
}

/** A row inside a Menu. */
export function MenuItem({ onClick, children, hint, disabled, danger }: {
  onClick: () => void;
  children: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      className={`flex w-full flex-col items-start rounded-lg px-3 py-1.5 text-left text-[13px] transition hover:bg-surface-2 disabled:opacity-40 ${danger ? "text-rose-600 dark:text-rose-400" : ""}`}>
      <span className="font-medium">{children}</span>
      {hint && <span className="text-xs text-ink-2">{hint}</span>}
    </button>
  );
}

export function MenuSeparator() {
  return <div className="mx-2 my-1 h-px bg-line" />;
}

export function Chevron({ open = false }: { open?: boolean }) {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className={`opacity-60 transition-transform ${open ? "rotate-180" : ""}`}>
      <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Radio list option with a title and a muted description. */
export function OptionRow({ checked, onChange, name, title, hint }: {
  checked: boolean;
  onChange: () => void;
  name: string;
  title: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2 transition ${checked ? "bg-accent-soft" : "hover:bg-surface-2"}`}>
      <input type="radio" name={name} className="mt-0.5" checked={checked} onChange={onChange} />
      <span className="min-w-0">
        <span className="block text-[13px] font-medium">{title}</span>
        {hint && <span className="block text-xs text-ink-2">{hint}</span>}
      </span>
    </label>
  );
}

/** Checkbox with a title and a muted description. */
export function CheckRow({ checked, onChange, title, hint }: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2 transition hover:bg-surface-2">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="block text-[13px] font-medium">{title}</span>
        {hint && <span className="block text-xs text-ink-2">{hint}</span>}
      </span>
    </label>
  );
}

/** Toggle-style switch for a single boolean setting. */
export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span className="min-w-0">
        <span className="block text-[13px] font-medium">{label}</span>
        {hint && <span className="block text-xs text-ink-2">{hint}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-[22px] w-[38px] rounded-full bg-line-strong transition peer-checked:bg-emerald-500 peer-focus-visible:ring-4 peer-focus-visible:ring-accent-soft" />
        <span className="absolute left-[2px] top-[2px] h-[18px] w-[18px] rounded-full bg-white shadow transition peer-checked:translate-x-4" />
      </span>
    </label>
  );
}

/** Floating toast at the bottom of the screen. */
export function Toast({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      <div className="max-w-lg rounded-full bg-[#1d1d1f]/90 px-5 py-2.5 text-[13px] font-medium text-white shadow-lg backdrop-blur dark:bg-[#f5f5f7]/90 dark:text-black">
        {message}
      </div>
    </div>
  );
}

/** Flash-message state whose timer resets on each new message (no early clear from an older timer). */
export function useFlash(ms = 3500) {
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const flash = useCallback((msg: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(msg);
    timer.current = setTimeout(() => setMessage(""), ms);
  }, [ms]);
  return [message, flash] as const;
}

/** Card section header: title + optional description and trailing content. */
export function SectionHeader({ title, description, children }: { title: ReactNode; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[17px] font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-ink-2">{description}</p>}
      </div>
      {children}
    </div>
  );
}
