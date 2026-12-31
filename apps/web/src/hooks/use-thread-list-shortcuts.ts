import type { ThreadSummary } from "@omni/client";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, type RefObject } from "react";
import type { Selection } from "react-aria-components";
import { leavesView } from "../lib/threads.ts";
import type { ThreadView } from "../lib/types.ts";
import { offerUndo } from "../lib/undo.ts";
import { usePrefetchThread } from "./use-mail.ts";
import { useMarkRead, useMarkSpam, useMoveToTrash } from "./use-mail-actions.ts";
import { announce, EDITABLE, OWN_KEYS, useShortcut } from "./use-shortcuts.ts";
import { useUndo } from "./use-undo.ts";

const each =
  <T>(run: (t: T) => void) =>
  (list: T[]) =>
    list.forEach(run);

const plural = (n: number) => (n === 1 ? "Thread" : `${n} threads`);

/**
 * The list's actions on one row, for its context menu. Each acts on the whole selection when
 * `id` is one of the checked rows, and on that row alone otherwise.
 */
export interface ThreadListActions {
  open: (id: string) => void;
  /** Read when any target is unread, unread otherwise. */
  read: (id: string) => void;
  spam: (id: string, into: boolean) => void;
  trash: (id: string) => void;
}

export function useThreadListShortcuts(options: {
  view: ThreadView;
  threads: ThreadSummary[];
  /** The open thread, if any. Its list stays beside it on desktop, so j/k and arrows open the neighbour. */
  threadId: string | undefined;
  href: (threadId: string) => string;
  selected: Selection;
  setSelected: (selection: Selection) => void;
  /** The GridList element; rows carry `data-key`. */
  listRef: RefObject<HTMLElement | null>;
  loadMore?: (() => void) | undefined;
}) {
  const { view, threadId, href, selected, setSelected, listRef, threads } = options;
  const navigate = useNavigate();
  const location = useLocation();
  const markRead = useMarkRead();
  const markSpam = useMarkSpam();
  const moveToTrash = useMoveToTrash();
  const prefetch = usePrefetchThread();
  useUndo();
  const cursorRef = useRef<string | null>(null);
  const ids = threads.map((t) => t.id);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const follow = (event: FocusEvent) => {
      const key = (event.target as Element | null)?.closest("[data-key]")?.getAttribute("data-key");
      if (key) cursorRef.current = key;
    };
    list.addEventListener("focusin", follow);
    return () => list.removeEventListener("focusin", follow);
  }, [listRef]);

  useEffect(() => {
    if (threadId) cursorRef.current = threadId;
  }, [threadId]);

  const cursor = () => {
    const focused = document.activeElement?.closest("[data-key]")?.getAttribute("data-key");
    for (const id of [focused, cursorRef.current, threadId]) if (id && ids.includes(id)) return id;
    return null;
  };

  const focusRow = (id: string) => {
    cursorRef.current = id;
    const row = () => listRef.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(id)}"]`);
    const found = row();
    if (found) return found.focus();
    const grid = listRef.current?.querySelector<HTMLElement>('[role="grid"]');
    const height = grid?.querySelector("[data-key]")?.getBoundingClientRect().height;
    const at = ids.indexOf(id);
    if (!grid || !height || at === -1) return;
    grid.scrollTop = at * height - (grid.clientHeight - height) / 2;
    requestAnimationFrame(() => requestAnimationFrame(() => row()?.focus()));
  };

  const open = (id: string) => void navigate({ href: href(id) });

  const close = () => {
    const path = location.pathname.slice(0, location.pathname.lastIndexOf("/"));
    void navigate({ href: path + location.searchStr });
  };

  const move = (delta: 1 | -1) => {
    const at = ids.indexOf(cursor() ?? "");
    const next = at === -1 ? 0 : at + delta;
    if (next >= ids.length) options.loadMore?.();
    const id = ids[Math.max(0, Math.min(ids.length - 1, next))];
    if (!id) return;
    prefetch(id);
    const ahead = ids[next + delta];
    if (ahead) prefetch(ahead);
    cursorRef.current = id;
    if (threadId) {
      const keepFocus = !!listRef.current?.contains(document.activeElement);
      open(id);
      if (keepFocus) focusRow(id);
    } else {
      focusRow(id);
    }
  };
  const moveRef = useRef(move);
  useEffect(() => {
    moveRef.current = move;
  });
  const has = threads.length > 0;
  useEffect(() => {
    const list = listRef.current;
    if (!list || !threadId || !has) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const delta = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (!delta) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest("[data-key]")) return;
      if (target.closest(EDITABLE) || target.closest(OWN_KEYS)) return;
      event.preventDefault();
      event.stopPropagation();
      moveRef.current(delta);
    };
    list.addEventListener("keydown", onKeyDown, true);
    return () => list.removeEventListener("keydown", onKeyDown, true);
  }, [listRef, threadId, has]);

  const targets = (row?: string) => {
    const checked = (id: string) => selected === "all" || selected.has(id);
    if (row && !checked(row)) return threads.filter((t) => t.id === row);
    if (selected === "all") return [...threads];
    if (selected.size) return threads.filter((t) => selected.has(t.id));
    const id = cursor();
    return threads.filter((t) => t.id === id);
  };

  const act = (
    list: ThreadSummary[],
    run: (list: ThreadSummary[]) => void,
    leaves: (t: ThreadSummary) => boolean,
    said: (n: number) => string,
    inverse?: (list: ThreadSummary[]) => void,
  ) => {
    if (!list.length) return;
    const gone = new Set(list.filter(leaves).map((t) => t.id));
    const from = threadId && gone.has(threadId) ? threadId : cursor();
    const at = ids.indexOf(from ?? "");
    const stays = (id: string | undefined) => !!id && !gone.has(id);
    const neighbour =
      ids.slice(at + 1).find(stays) ?? ids.slice(0, Math.max(at, 0)).findLast(stays);
    const hadFocus = !!listRef.current?.contains(document.activeElement);
    run(list);
    setSelected(new Set());
    announce(said(list.length));
    if (inverse) offerUndo(said(list.length), () => inverse(list));
    const current = cursor();
    if (current && gone.has(current) && neighbour) {
      cursorRef.current = neighbour;
      if (hadFocus) requestAnimationFrame(() => focusRow(neighbour));
    }
    if (threadId && gone.has(threadId)) {
      if (neighbour) open(neighbour);
      else close();
    }
  };

  useShortcut("next", () => move(1), has);
  useShortcut("previous", () => move(-1), has);
  useShortcut(
    "open",
    () => {
      const id = cursor();
      if (id) open(id);
    },
    has,
  );
  useShortcut(
    "select",
    () => {
      const id = cursor();
      if (!id) return;
      const next = new Set(selected === "all" ? ids : selected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setSelected(next);
    },
    has,
  );
  const read = (row?: string) => {
    const list = targets(row);
    const toRead = list.some((t) => t.unread);
    act(
      list,
      each((t: ThreadSummary) => markRead.mutate({ threadId: t.id, read: toRead })),
      () => false,
      (n) => `${plural(n)} marked ${toRead ? "read" : "unread"}`,
    );
  };
  const spam = (row: string | undefined, into: boolean) =>
    act(
      targets(row),
      each((t: ThreadSummary) => markSpam.mutate({ threadId: t.id, spam: into })),
      () => leavesView(into ? "spam" : "notSpam", view),
      (n) => (into ? `${plural(n)} reported as spam` : `${plural(n)} moved to Inbox`),
      each((t: ThreadSummary) => markSpam.mutate({ threadId: t.id, spam: !into })),
    );
  const trash = (row: string) =>
    act(
      targets(row),
      each((t: ThreadSummary) => moveToTrash.mutate({ threadId: t.id })),
      () => leavesView("trash", view),
      (n) => `${plural(n)} moved to Trash`,
    );
  useShortcut("read", () => read(), has);
  useShortcut("spam", () => spam(undefined, view !== "spam"), has && view !== "sent");
  useShortcut("close", close, !!threadId);
  const result: ThreadListActions = { open, read, spam, trash };
  return result;
}
