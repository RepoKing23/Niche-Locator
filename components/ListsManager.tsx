"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import AccurateRun from "./AccurateRun";
import DataTable, { type ActionContext } from "./DataTable";
import SaveToList from "./SaveToList";
import { MenuItem, Notice } from "./ui";
import type { Column } from "./columns";
import { accuracyLabel, withScores } from "@/lib/scoring";
import { getStore } from "@/lib/store";
import type { CityRow, KeywordList, ListItem } from "@/lib/types";

/** Keyword manager: named lists of saved rows, with notes, move/copy, and exports. */
/** `active` = this tab is visible; data is refreshed each time it becomes visible. */
export default function ListsManager({ mode, active: visible = true }: { mode: "live" | "demo"; active?: boolean }) {
  const [lists, setLists] = useState<KeywordList[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [items, setItems] = useState<ListItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [newName, setNewName] = useState("");
  const [renaming, setRenamingState] = useState<string | null>(null);
  const renamingRef = useRef<string | null>(null);
  const setRenaming = (id: string | null) => {
    renamingRef.current = id;
    setRenamingState(id);
  };
  const [error, setError] = useState("");

  const store = getStore;

  const loadLists = useCallback(async () => {
    try {
      const ls = await store().listLists();
      setLists(ls);
      setActiveId((cur) => (cur && ls.some((l) => l.id === cur) ? cur : ls[0]?.id ?? null));
    } catch (e) {
      setError((e as Error).message);
      setLists([]);
    }
  }, [store]);

  const loadItems = useCallback(async (listId: string | null) => {
    if (!listId) return setItems([]);
    setLoadingItems(true);
    try {
      setItems(await store().getItems(listId));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingItems(false);
    }
  }, [store]);

  // Refresh when the tab is shown (rows may have been saved from Research meanwhile).
  useEffect(() => {
    if (visible) void (async () => loadLists())();
  }, [visible, loadLists]);

  useEffect(() => {
    if (visible) void (async () => loadItems(activeId))();
  }, [visible, activeId, loadItems]);

  const active = lists?.find((l) => l.id === activeId) ?? null;

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const createList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    void act(async () => {
      const l = await store().createList(newName);
      setNewName("");
      await loadLists();
      setActiveId(l.id);
    });
  };

  const renameList = (id: string, name: string) => {
    if (renamingRef.current !== id) return Promise.resolve();
    renamingRef.current = null;
    setRenaming(null);
    const current = lists?.find((l) => l.id === id)?.name;
    if (!name.trim() || name.trim() === current) return Promise.resolve();
    return act(async () => {
      await store().renameList(id, name);
      await loadLists();
    });
  };

  const deleteList = (l: KeywordList) => {
    if (!window.confirm(`Delete “${l.name}” and its ${l.itemCount} saved rows?`)) return;
    void act(async () => {
      await store().deleteList(l.id);
      await loadLists();
    });
  };

  // The table keys rows by id, so each saved item gets its own id (same city can appear for several niches).
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const rows: CityRow[] = useMemo(() => items.map((i) => withScores({ ...i.row, id: i.id })), [items]);

  const saveNote = useCallback((id: string, note: string) => {
    const item = byId.get(id);
    if (!item || item.note === note) return;
    setItems((cur) => cur.map((i) => (i.id === id ? { ...i, note } : i)));
    void getStore().updateItem(id, { note }).catch((e: Error) => setError(e.message));
  }, [byId, setError]);

  const extraColumns: Column[] = useMemo(() => [
    { key: "niche", label: "Niche", defaultVisible: true, help: "Niche researched", value: (r) => byId.get(r.id)?.niche ?? null },
    {
      key: "note", label: "Note", defaultVisible: true, help: "Your note (click to edit)",
      value: (r) => byId.get(r.id)?.note ?? "",
      render: (r) => <NoteCell key={r.id} value={byId.get(r.id)?.note ?? ""} onSave={(v) => saveNote(r.id, v)} />,
    },
    {
      key: "accuracy", label: "Data", defaultVisible: true,
      help: "Exact = live SERP + Google Ads city volume; SERP checked = live SERP only; Estimated = from national data. Use “Accurate data” to upgrade rows.",
      value: (r) => accuracyLabel(r),
      render: (r) => {
        const a = accuracyLabel(r);
        const cls = a === "Exact" ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
          : a === "SERP checked" ? "bg-accent-soft text-accent"
            : "bg-surface-2 text-ink-2";
        return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{a}</span>;
      },
    },
    {
      key: "saved", label: "Saved", defaultVisible: false, help: "Date saved to the list",
      value: (r) => byId.get(r.id)?.createdAt.slice(0, 10) ?? null,
    },
  ], [byId, saveNote]);

  const searchText = useCallback((r: CityRow) => {
    const i = byId.get(r.id);
    return i ? `${i.niche} ${i.note}` : "";
  }, [byId]);

  const exportList = async (ctx: ActionContext) => {
    if (!active) return;
    try {
      const { buildListWorkbook, downloadWorkbook, listFilename } = await import("@/lib/reportWorkbook");
      const picked = ctx.target.map((r) => byId.get(r.id)!).filter(Boolean);
      await downloadWorkbook(buildListWorkbook(active.name, picked, ctx.scope), listFilename(active.name));
    } catch (e) {
      ctx.flash(`Export failed: ${(e as Error).message}`);
    }
  };

  const removeRows = (ctx: ActionContext) => {
    if (!window.confirm(`Remove ${ctx.target.length} rows from “${active?.name}”?`)) return;
    void act(async () => {
      await store().removeItems(ctx.target.map((r) => r.id));
      ctx.clearSelection();
      await Promise.all([loadItems(activeId), loadLists()]);
    });
  };

  const transfer = (ctx: ActionContext, move: boolean) => async (to: KeywordList) => {
    await store().copyItems(ctx.target.map((r) => r.id), to.id, move);
    ctx.flash(`${move ? "Moved" : "Copied"} ${ctx.target.length} rows to “${to.name}”.`);
    if (move) ctx.clearSelection();
    await Promise.all([loadItems(activeId), loadLists()]);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      <aside className="card h-fit space-y-3 p-3 lg:sticky lg:top-20">
        <div className="px-2 pt-1 text-[17px] font-semibold tracking-tight">Lists</div>
        {lists === null && <div className="px-2 text-[13px] text-ink-2">Loading…</div>}
        {lists?.length === 0 && (
          <p className="px-2 text-[13px] text-ink-2">
            No lists yet. Run a search on Research, tick rows and use <b>Save to list</b> — or create one below.
          </p>
        )}
        <ul className="space-y-0.5">
          {lists?.map((l) => (
            <li key={l.id}>
              {renaming === l.id ? (
                <form onSubmit={(e) => { e.preventDefault(); void renameList(l.id, (e.currentTarget.elements.namedItem("name") as HTMLInputElement).value); }}>
                  <input name="name" autoFocus defaultValue={l.name} className="input w-full py-1" aria-label="List name"
                    onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                    onBlur={(e) => void renameList(l.id, e.target.value)} />
                </form>
              ) : (
                <div className={`group flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[13px] transition ${l.id === activeId ? "bg-accent text-white" : "hover:bg-surface-2"}`}>
                  <button type="button" className="flex-1 truncate text-left font-medium" onClick={() => setActiveId(l.id)}
                    aria-current={l.id === activeId ? "true" : undefined}>
                    {l.name}
                  </button>
                  <span className={`text-xs tabular-nums ${l.id === activeId ? "text-white/80" : "text-ink-2"}`}>{l.itemCount}</span>
                  <span className="flex opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
                    <button type="button" className="rounded px-1 text-xs opacity-70 hover:opacity-100" title="Rename" aria-label={`Rename ${l.name}`}
                      onClick={() => setRenaming(l.id)}>✎</button>
                    <button type="button" className="rounded px-1 text-sm opacity-70 hover:opacity-100" title="Delete" aria-label={`Delete ${l.name}`}
                      onClick={() => deleteList(l)}>×</button>
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
        <form onSubmit={createList} className="flex gap-1.5 border-t border-line pt-3">
          <input className="input min-w-0 flex-1 py-1" placeholder="New list" aria-label="New list name" value={newName}
            onChange={(e) => setNewName(e.target.value)} />
          <button className="btn-primary" disabled={!newName.trim()}>Add</button>
        </form>
      </aside>

      <div className="min-w-0 space-y-4">
        {error && <Notice tone="error" onClose={() => setError("")}>{error}</Notice>}
        {active ? (
          <>
            <div className="flex items-baseline justify-between gap-3 px-1">
              <h2 className="truncate text-[22px] font-semibold tracking-tight">{active.name}</h2>
              <span className="shrink-0 text-[13px] text-ink-2">
                {items.length.toLocaleString()} saved row{items.length === 1 ? "" : "s"}{loadingItems && " · loading…"}
              </span>
            </div>
            <DataTable
              key={active.id}
              storageKey="lists"
              rows={rows}
              exportName={`${active.name} keyword list`}
              extraColumns={extraColumns}
              searchText={searchText}
              exportActions={(ctx, close) => (
                <MenuItem disabled={!ctx.target.length} onClick={() => { close(); void exportList(ctx); }}
                  hint="Summary, Rows (with niche & notes), SERP Details">
                  Full report (Excel)
                </MenuItem>
              )}
              actions={(ctx) => (
                <>
                  <AccurateRun mode={mode} flash={ctx.flash}
                    items={ctx.target.map((r) => byId.get(r.id)!).filter(Boolean)}
                    onUpdated={(updated) => {
                      const map = new Map(updated.map((u) => [u.id, u]));
                      setItems((cur) => cur.map((i) => map.get(i.id) ?? i));
                    }} />
                  <SaveToList label="Move to" count={ctx.target.length} flash={ctx.flash} items={() => []}
                    excludeListId={active.id} onPick={transfer(ctx, true)} />
                  <SaveToList label="Copy to" count={ctx.target.length} flash={ctx.flash} items={() => []}
                    excludeListId={active.id} onPick={transfer(ctx, false)} />
                  <button type="button" className="btn-danger" disabled={!ctx.target.length} onClick={() => removeRows(ctx)}>
                    Remove ({ctx.target.length.toLocaleString()})
                  </button>
                </>
              )}
            />
          </>
        ) : (
          lists && (
            <div className="card px-6 py-16 text-center">
              <div className="text-[17px] font-semibold tracking-tight">{lists.length ? "Pick a list" : "No saved keywords yet"}</div>
              <p className="mx-auto mt-1 max-w-sm text-[13px] text-ink-2">
                {lists.length
                  ? "Choose a list on the left to see its rows."
                  : "Run a search on Research or Keyword Check, tick the rows you like and use Save to list."}
              </p>
              {!lists.length && <Link href="/" className="btn-primary mt-5">Go to Research</Link>}
            </div>
          )
        )}
      </div>
    </div>
  );
}

function NoteCell({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  return (
    <input className="w-48 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-[13px] outline-none transition placeholder:text-ink-3 hover:border-line-strong focus:border-accent focus:bg-surface"
      placeholder="Add note…" aria-label="Note" value={text} onChange={(e) => setText(e.target.value)}
      onBlur={() => onSave(text.trim())} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
  );
}
