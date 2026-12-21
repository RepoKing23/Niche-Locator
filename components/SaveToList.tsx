"use client";

import { useCallback, useState } from "react";
import { Chevron, useDismiss } from "./ui";
import { getStore } from "@/lib/store";
import type { KeywordList, NewListItem } from "@/lib/types";

type Props = {
  /** Builds the rows to save when a list is chosen. */
  items: () => NewListItem[];
  count: number;
  flash: (message: string) => void;
  onSaved?: () => void;
  /** List to hide from the menu (e.g. the list currently open). */
  excludeListId?: string;
  label?: string;
  /** When set, the menu moves/copies existing items instead of saving new rows. */
  onPick?: (list: KeywordList) => Promise<void>;
  buttonClass?: string;
};

/** "Save to list ▾" menu: pick an existing keyword list or create a new one. */
export default function SaveToList({ items, count, flash, onSaved, excludeListId, label = "Save to list", onPick, buttonClass = "btn" }: Props) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss(open, close);
  const [lists, setLists] = useState<KeywordList[] | null>(null);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);

  const shown = lists?.filter((l) => l.id !== excludeListId);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      try {
        setLists(await getStore().listLists());
      } catch (e) {
        flash((e as Error).message);
      }
    }
  };

  const saveTo = async (list: KeywordList) => {
    setBusy(true);
    try {
      if (onPick) await onPick(list);
      else {
        const n = await getStore().saveItems(list.id, items());
        flash(`Saved ${n} row${n === 1 ? "" : "s"} to “${list.name}”.`);
      }
      setOpen(false);
      onSaved?.();
    } catch (e) {
      flash((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const createAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    try {
      const list = await getStore().createList(newName);
      setNewName("");
      await saveTo(list);
    } catch (err) {
      flash((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button type="button" className={buttonClass} disabled={!count || busy} onClick={toggle} aria-expanded={open}
        title={count ? undefined : "Select rows first"}>
        {label} ({count.toLocaleString()})
        <Chevron open={open} />
      </button>
      {open && (
        <div className="popover absolute right-0 z-40 mt-2 w-72 p-1.5">
          <div className="max-h-60 overflow-auto">
            {lists === null && <div className="px-3 py-2 text-[13px] text-ink-2">Loading…</div>}
            {shown?.map((l) => (
              <button key={l.id} type="button" disabled={busy} onClick={() => saveTo(l)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-[13px] font-medium hover:bg-surface-2 disabled:opacity-40">
                <span className="truncate">{l.name}</span>
                <span className="text-xs font-normal tabular-nums text-ink-2">{l.itemCount}</span>
              </button>
            ))}
            {shown?.length === 0 && <div className="px-3 py-2 text-[13px] text-ink-2">No other lists yet — create one below.</div>}
          </div>
          <form onSubmit={createAndSave} className="mt-1 flex gap-1.5 border-t border-line p-1.5 pt-2.5">
            <input className="input min-w-0 flex-1 py-1" placeholder="New list name" aria-label="New list name"
              value={newName} onChange={(e) => setNewName(e.target.value)} />
            <button className="btn-primary" disabled={busy || !newName.trim()}>Create</button>
          </form>
        </div>
      )}
    </div>
  );
}
