import { ApiError } from "@omni/client";
import { useRouter, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo } from "react";
import { Skeleton, SkeletonBox } from "skullet/react";
import { EmptyState } from "@/components/empty/empty-state";
import {
  IconChevronDoubleRight,
  IconCircle,
  IconCircleCheck,
  IconEllipsis,
  IconTrash,
} from "@/components/icons/central";
import { Button, PageBarActions } from "@/components/ui/button";
import { BAR, useInShellPanel } from "@/components/shell/shell-panel";
import { Menu, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useCalendarTask } from "@/hooks/use-calendar-tasks.ts";
import type { CalendarTask, CalendarTaskChange } from "@/lib/calendar-tasks.ts";
import { isClosed, statusOf } from "@/lib/task-status.ts";
import {
  TaskDescription,
  TaskDetails,
  TaskFollowUp,
  TaskHeading,
  useDeleteCalendarThisTask,
  useSaveCalendarTask,
} from "./task-detail.tsx";

/** The open task in the page's URL (`?task=`): its id, its link, and a way to open or close one. */
export function useOpenTask() {
  const router = useRouter();
  const { task: open } = useSearch({ strict: false }) as { task?: string };
  const at = useCallback(
    (task: string | undefined) =>
      router.buildLocation({
        to: ".",
        search: ((prev: Record<string, unknown>) => ({ ...prev, task })) as never,
      }).href,
    [router],
  );
  return useMemo(
    () => ({
      id: open ?? null,
      href: (id: string) => at(id),
      close: () => void router.history.push(at(undefined)),
    }),
    [open, at, router],
  );
}

export const TASK_PANEL_WIDTH = 480;
export const TASK_PANEL_MIN = 360;
export const TASK_PANEL_MAX = 4096;
export const TASK_PANEL_KEY = "omni:task-panel-width";

const isControl = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  !!target.closest("input, textarea, select, [contenteditable], [role=listbox], [role=dialog]");

function useCloseOnEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || isControl(event.target)) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
}

type PanelProps = { id: string; onClose: () => void };

export function TaskPanel(props: PanelProps) {
  const query = useCalendarTask(props.id);
  const task = query.data?.task;
  useCloseOnEscape(props.onClose);
  return (
    <section
      aria-label="Task"
      className={`flex min-w-0 flex-1 flex-col bg-background ${useInShellPanel() ? "" : "border-s"}`}
    >
      {task ? (
        <OwnTask task={task} onClose={props.onClose} />
      ) : (
        <Unloaded query={query} onClose={props.onClose} />
      )}
    </section>
  );
}

function OwnTask(props: { task: CalendarTask; onClose: () => void }) {
  const { task } = props;
  const save = useSaveCalendarTask(task.id);
  const remove = useDeleteCalendarThisTask(task.id, props.onClose);
  return (
    <TaskBody
      task={task}
      save={save}
      remove={remove}
      onClose={props.onClose}
      details={<TaskDetails task={task} onSave={save} />}
    />
  );
}

function Unloaded(props: {
  query: { isPending: boolean; error: unknown; refetch: () => Promise<unknown> };
  onClose: () => void;
}) {
  const { query } = props;
  return (
    <>
      <PanelHeader onClose={props.onClose} />
      {query.isPending ? (
        <Skeleton loading label="Loading task" skeleton={<PanelBones />}>
          {null}
        </Skeleton>
      ) : (
        <div className="flex flex-1 flex-col">
          {query.error instanceof ApiError && query.error.status === 404 ? (
            <EmptyState figure="loupe" title="This task is gone" />
          ) : (
            <EmptyState figure="plug" title="This task didn't load">
              <Button size="sm" intent="outline" onPress={() => void query.refetch()}>
                Try again
              </Button>
            </EmptyState>
          )}
        </div>
      )}
    </>
  );
}

function TaskBody(props: {
  task: CalendarTask;
  save: (change: CalendarTaskChange, settled?: () => void) => void;
  remove: { isPending: boolean; run: () => void };
  onClose: () => void;
  details: React.ReactNode;
}) {
  const { task, save, remove } = props;
  const closed = isClosed(statusOf(task));
  return (
    <>
      <PanelHeader onClose={props.onClose}>
        <MenuTrigger>
          <Button intent="outline" size="sq-sm" aria-label="More" isPending={remove.isPending}>
            <IconEllipsis />
          </Button>
          <Menu placement="bottom end" aria-label="Task">
            <MenuItem
              id="done"
              textValue={closed ? "Reopen" : "Mark as done"}
              onAction={() =>
                save(closed ? { status: "todo", done: false } : { status: "done", done: true })
              }
            >
              {closed ? <IconCircle /> : <IconCircleCheck />}
              <MenuLabel>{closed ? "Reopen" : "Mark as done"}</MenuLabel>
            </MenuItem>
            <MenuSeparator />
            <MenuItem id="delete" textValue="Delete task" intent="danger" onAction={remove.run}>
              <IconTrash />
              <MenuLabel>Delete task</MenuLabel>
            </MenuItem>
          </Menu>
        </MenuTrigger>
      </PanelHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-6 pt-1 pb-6">
        <div className="flex flex-col gap-3">
          <TaskHeading task={task} onSave={save} />
          <TaskDescription task={task} onSave={save} />
        </div>
        {props.details}
        <TaskFollowUp task={task} onSave={save} />
      </div>
    </>
  );
}

function PanelHeader(props: { onClose: () => void; children?: React.ReactNode }) {
  return (
    <div className={`flex h-bar shrink-0 items-center gap-1.5 ps-4 pe-2 ${BAR}`}>
      <PageBarActions>
        <Button intent="outline" size="sq-sm" aria-label="Close task" onPress={props.onClose}>
          <IconChevronDoubleRight />
        </Button>
        <span className="flex-1" />
        {props.children}
      </PageBarActions>
    </div>
  );
}

function PanelBones() {
  return (
    <div className="flex flex-col gap-5 px-5 py-6">
      <SkeletonBox width="60%" height={12} />
      <SkeletonBox width="85%" height={10} />
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <SkeletonBox width={72} height={10} />
          <SkeletonBox width={`${30 + ((i * 11) % 30)}%`} height={10} />
        </div>
      ))}
    </div>
  );
}
