import {
  type CrmRecordKind,
  DUE_GROUPS,
  dueGroup,
  dueLabel,
  dueOnDrop,
  type CrmTask,
  type DueGroup,
} from "@omni/client";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CreateMenu } from "./create-menu.tsx";
import { createContext, use, useEffect, useMemo, useRef, useState } from "react";
import { Skeleton, SkeletonBox } from "skullet/react";
import { EmptyState } from "@/components/empty/empty-state";
import { ListFailed } from "@/components/inbox/thread-list";
import { StorageFrame } from "@/components/storage/storage-frame";
import { Button } from "@/components/ui/button";
import { Checkbox, CheckboxField } from "@/components/ui/checkbox";
import { Heading } from "@/components/ui/heading";
import { ResizeGrip, useStoredWidth } from "@/components/ui/resize-grip";
import { ShellPane } from "@/components/shell/shell-panel";
import { useIsMobile } from "@/hooks/use-mobile.ts";
import { Link } from "@/components/ui/link";
import { contextMenuProps } from "@/components/ui/context-menu";
import { IconChecklist } from "@/components/icons/central";
import { useTaskMenu } from "./task-menu.ts";
import { useCrmTasks, useUpdateTask } from "@/hooks/use-crm-tasks.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { currentId, stableId } from "@/lib/crm-pending.ts";
import { recordFilter, taskRecord, taskPath, type TaskFilter } from "@/lib/crm-tasks.ts";
import { crmErrorToast } from "./crm-errors.ts";
import { RecordMark } from "./record-list.tsx";
import type { FilterKind } from "./list-filters.tsx";
import { ListFilter } from "./list-toolbar.tsx";
import { MemberAvatar } from "./member-avatar.tsx";
import { NewTaskDialog, useMemberNames } from "./task-dialog.tsx";
import {
  TASK_PANEL_KEY,
  TASK_PANEL_MAX,
  TASK_PANEL_MIN,
  TASK_PANEL_WIDTH,
  TaskPanel,
  useOpenTask,
} from "@/components/tasks/task-panel.tsx";
import { TaskRail } from "./task-rail.tsx";

/** Every task in the workspace: mine, everyone's (by assignee and due), or done. */
export function TasksPage(props: {
  /** A member id, `none` or `anyone`; left out, the person's own. */
  assignee?: string | undefined;
  status?: "done" | undefined;
  q: string;
  /** The task open in the panel beside the list. */
  task?: string;
}) {
  const open = useOpenTask();
  const panel = useStoredWidth(TASK_PANEL_KEY, TASK_PANEL_WIDTH, TASK_PANEL_MIN, TASK_PANEL_MAX);
  const rowRef = useRef<HTMLDivElement>(null);
  const room = useRoom(rowRef);
  const phone = useIsMobile() || room < LIST_BESIDE + TASK_PANEL_MIN;
  const width = Math.min(panel.width, room - LIST_MIN);
  const listRef = useRef<HTMLDivElement>(null);
  const [resizing, setResizing] = useState(false);
  const opened = useMemo(
    () => ({ id: props.task ?? null, href: open.href }),
    [props.task, open.href],
  );
  const [adding, setAdding] = useState(false);
  const filter: TaskFilter = {
    status: props.status ?? "open",
    assignee: props.assignee === "anyone" ? undefined : (props.assignee ?? "me"),
    q: props.q,
  };
  const list = (
    <StorageFrame
      title={
        <div className="flex min-w-0 items-center gap-3">
          <Heading className="truncate text-md">Tasks</Heading>
        </div>
      }
      actions={
        <>
          <ListFilter
            search={{ assignee: props.assignee, status: props.status }}
            filters={TASK_FILTERS}
          />
          <CreateMenu />
        </>
      }
    >
      <div
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-6"
        {...contextMenuProps(
          () => [{ icon: IconChecklist, label: "New task", onAction: () => setAdding(true) }],
          "Tasks",
        )}
      >
        <TaskList
          filter={filter}
          grouped={props.status !== "done"}
          showRecord
          searched={!!props.q}
          onNew={() => setAdding(true)}
        />
      </div>
      {adding && <NewTaskDialog onClose={() => setAdding(false)} />}
    </StorageFrame>
  );
  return (
    <OpenTaskContext value={opened}>
      <div
        ref={rowRef}
        className={`flex h-svh min-h-0 min-w-0 flex-1 ${resizing ? "cursor-ew-resize select-none" : ""}`}
      >
        <div
          ref={listRef}
          className={`flex min-w-80 flex-1 flex-col ${phone && props.task ? "hidden" : ""}`}
        >
          {list}
        </div>
        {props.task && (
          <ShellPane
            shell={!phone}
            width={phone ? undefined : width}
            inPlace={`relative flex min-w-0 ${phone ? "flex-1 *:border-s-0" : "shrink"}`}
            grip={
              phone
                ? undefined
                : (className) => (
                    <ResizeGrip
                      className={className}
                      label="Resize tasks"
                      width={() => listRef.current?.offsetWidth ?? 0}
                      onResize={(next) =>
                        panel.set(
                          (listRef.current?.offsetWidth ?? 0) + width - Math.max(LIST_MIN, next),
                        )
                      }
                      onReset={panel.reset}
                      onResizingChange={setResizing}
                    />
                  )
            }
          >
            <TaskPanel key={stableId(props.task)} id={props.task} onClose={open.close} />
          </ShellPane>
        )}
      </div>
    </OpenTaskContext>
  );
}

const TASK_FILTERS: FilterKind[] = ["assignee", "status"];

const LIST_MIN = 320;
const LIST_BESIDE = 480;

function useRoom(ref: React.RefObject<HTMLElement | null>) {
  const [room, setRoom] = useState(Infinity);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const measure = () =>
      setRoom(document.documentElement.clientWidth - element.getBoundingClientRect().left);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(document.documentElement);
    return () => observer.disconnect();
  }, [ref]);
  return room;
}

const OpenTaskContext = createContext<{
  id: string | null;
  href: (id: string) => string;
} | null>(null);

/** A record's own tasks, open first then done, with a way to add one. */
export function RecordTasks(props: { kind: CrmRecordKind; id: string }) {
  const [adding, setAdding] = useState(false);
  const filter = recordFilter(props.kind, props.id);
  const open = useOpenTask();
  if (open.id)
    return <TaskPanel key={stableId(open.id)} id={open.id} onClose={open.close} inPlace />;
  return (
    <div className="flex flex-col gap-6 lg:min-h-[calc(100dvh-8rem)]">
      <TaskRail filter={filter} onNew={() => setAdding(true)} />
      {adding && (
        <NewTaskDialog
          record={{ kind: props.kind, id: props.id }}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  );
}

function TaskList(props: {
  filter: TaskFilter;
  grouped: boolean;
  showRecord: boolean;
  searched?: boolean;
  onNew?: () => void;
}) {
  const list = useCrmTasks(props.filter);
  if (list.isPending) {
    return (
      <Skeleton loading label="Loading tasks" skeleton={<TaskBones />}>
        {null}
      </Skeleton>
    );
  }
  if (list.isError) return <ListFailed retry={() => void list.refetch()} />;
  if (!list.tasks.length) {
    if (!props.grouped && !props.showRecord) return null;
    return props.searched ? (
      <EmptyState figure="loupe" title="Nothing matches" />
    ) : (
      <EmptyState
        figure="cabinet"
        title={props.filter.status === "done" ? "No done tasks" : "No tasks"}
      >
        {props.onNew && props.filter.status !== "done" && (
          <Button size="sm" onPress={props.onNew}>
            New task
          </Button>
        )}
      </EmptyState>
    );
  }
  const more = list.hasNextPage && (
    <Button
      size="sm"
      intent="plain"
      className="self-start"
      isPending={list.isFetchingNextPage}
      onPress={() => void list.fetchNextPage()}
    >
      Show more
    </Button>
  );
  if (!props.grouped) {
    return (
      <div className="flex flex-col gap-1">
        <TaskRows tasks={list.tasks} showRecord={props.showRecord} />
        {more}
      </div>
    );
  }
  return (
    <div className="flex flex-col">
      <DueSections tasks={list.tasks} showRecord={props.showRecord} />
      {more}
    </div>
  );
}

function DueSections(props: { tasks: CrmTask[]; showRecord: boolean }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const update = useUpdateTask();
  const [lifted, setLifted] = useState<CrmTask | null>(null);
  const now = new Date();
  const drop = (event: DragEndEvent) => {
    setLifted(null);
    const task = props.tasks.find((each) => each.id === event.active.id);
    const group = DUE_GROUPS.find(({ id }) => id === event.over?.id);
    if (!task || !group) return;
    const dueAt = dueOnDrop(task, group.id, now);
    if (dueAt === undefined) return;
    update.mutate(
      { id: task.id, dueAt },
      { onError: (error) => crmErrorToast(error, "The task was not rescheduled") },
    );
  };
  const shown = DUE_GROUPS.filter(
    ({ id }) =>
      props.tasks.some((task) => dueGroup(task, now) === id) || (lifted && id !== "overdue"),
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={(event: DragStartEvent) =>
        setLifted(props.tasks.find((task) => task.id === event.active.id) ?? null)
      }
      onDragEnd={drop}
      onDragCancel={() => setLifted(null)}
    >
      {shown.map(({ id, label }, index) => (
        <DueSection
          key={id}
          group={id}
          label={label}
          first={index === 0}
          tasks={props.tasks.filter((task) => dueGroup(task, now) === id)}
          lifted={lifted}
          showRecord={props.showRecord}
        />
      ))}
      <DragOverlay dropAnimation={null}>
        {lifted && (
          <ul className="cursor-grabbing rounded-lg border bg-background">
            <TaskRow task={lifted} showRecord={props.showRecord} />
          </ul>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function DueSection(props: {
  group: DueGroup;
  label: string;
  first: boolean;
  tasks: CrmTask[];
  lifted: CrmTask | null;
  showRecord: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: props.group,
    disabled: props.group === "overdue",
  });
  const taking = isOver && !!props.lifted && dueOnDrop(props.lifted, props.group) !== undefined;
  return (
    <section
      ref={setNodeRef}
      aria-label={props.label}
      data-taking={taking || undefined}
      className="flex flex-col rounded-lg transition-colors duration-150 ease-out data-taking:bg-hover"
    >
      <h3
        className={`flex items-end gap-1.5 px-2 pb-2 text-xs text-muted-foreground ${props.first ? "h-9" : "h-12"}`}
      >
        {props.label}
        <span className="text-subtle-foreground tabular-nums">{props.tasks.length}</span>
      </h3>
      <ul className="flex min-h-12 flex-col">
        {props.tasks.map((task) => (
          <DraggableTask key={stableId(task.id)} task={task} showRecord={props.showRecord} />
        ))}
      </ul>
    </section>
  );
}

function DraggableTask(props: { task: CrmTask; showRecord: boolean }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: props.task.id });
  return (
    <TaskRow
      task={props.task}
      showRecord={props.showRecord}
      lift={{
        ref: setNodeRef,
        onPointerDownCapture: listeners?.onPointerDown as React.PointerEventHandler | undefined,
        hidden: isDragging,
      }}
    />
  );
}

function TaskRows(props: { tasks: CrmTask[]; showRecord: boolean }) {
  return (
    <ul className="flex flex-col">
      {props.tasks.map((task) => (
        <TaskRow key={stableId(task.id)} task={task} showRecord={props.showRecord} />
      ))}
    </ul>
  );
}

/** One task: its check, title, record, due day and assignee. */
export function TaskRow(props: {
  task: CrmTask;
  showRecord: boolean;
  lift?: {
    ref: (element: HTMLElement | null) => void;
    onPointerDownCapture: React.PointerEventHandler | undefined;
    hidden: boolean;
  };
}) {
  const { task } = props;
  const { href: inWorkspace } = useWorkspacePaths();
  const opened = use(OpenTaskContext);
  const update = useUpdateTask();
  const names = useMemberNames();
  const assignee = names.find((member) => member.id === task.assigneeMemberId);
  const record = props.showRecord ? taskRecord(task) : null;
  const done = !!task.completedAt;
  const overdue = !done && !!task.dueAt && new Date(task.dueAt) < new Date();
  const toggle = (next: boolean) =>
    update.mutate(
      { id: task.id, done: next },
      { onError: (error) => crmErrorToast(error, "The task was not changed") },
    );
  const menu = useTaskMenu();
  const href = opened ? opened.href(task.id) : inWorkspace(taskPath(task.id));
  return (
    <li
      {...contextMenuProps(() => menu(task, href), task.title)}
      ref={props.lift?.ref}
      onPointerDownCapture={props.lift?.onPointerDownCapture}
      className={`group flex h-12 min-w-0 items-center gap-3 rounded-lg px-2 transition-colors duration-150 ease-out ${isOpen(opened?.id, task.id) ? "bg-accent" : "hover:bg-hover"} ${props.lift?.hidden ? "opacity-0" : ""}`}
    >
      <CheckboxField
        aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`}
        isSelected={done}
        onChange={toggle}
      >
        <Checkbox />
      </CheckboxField>
      <Link
        href={href}
        className={`min-w-0 flex-1 truncate text-sm ${done ? "text-muted-foreground" : "text-foreground"}`}
      >
        {task.title}
      </Link>
      {record && (
        <Link
          href={inWorkspace(`/crm/${record.kind}/${encodeURIComponent(record.id)}`)}
          className="flex max-w-48 min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground hover:text-foreground max-sm:hidden"
        >
          <RecordMark
            name={record.name}
            square={record.kind === "companies"}
            who={"domain" in record && record.domain ? { domain: record.domain } : null}
            size={16}
          />
          <span className="truncate">{record.name}</span>
        </Link>
      )}
      <span
        className={`w-20 shrink-0 text-end text-xs tabular-nums ${overdue ? "text-danger" : "text-muted-foreground"}`}
      >
        {dueLabel(done ? task.completedAt : task.dueAt)}
      </span>
      <span className="flex w-5 shrink-0 justify-center" title={assignee?.name}>
        {assignee && <MemberAvatar name={assignee.name} image={assignee.image} size={20} />}
      </span>
    </li>
  );
}

const isOpen = (opened: string | null | undefined, id: string) =>
  !!opened && currentId(opened) === currentId(id);

function TaskBones() {
  return (
    <div className="flex flex-col">
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="flex h-12 items-center gap-3 px-2">
          <SkeletonBox width={16} height={16} radius="4px" />
          <span className="min-w-0 flex-1">
            <SkeletonBox width={`${30 + ((i * 17) % 40)}%`} height={10} />
          </span>
          <SkeletonBox width={48} height={10} />
          <SkeletonBox width={20} height={20} radius="999px" />
        </div>
      ))}
    </div>
  );
}
