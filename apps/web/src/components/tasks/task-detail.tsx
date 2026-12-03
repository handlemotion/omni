import { useState } from "react";
import { IconDescription } from "@/components/icons/central";
import { Input } from "@/components/ui/input";
import { TextField } from "@/components/ui/text-field";
import { Textarea } from "@/components/ui/textarea";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useDeleteCalendarTask } from "@/hooks/use-calendar-tasks.ts";
import { useMember } from "@/hooks/use-session.ts";
import {
  updateCalendarTaskMutation,
  type CalendarTask,
  type CalendarTaskChange,
} from "@/lib/calendar-tasks.ts";
import { stableId } from "@/lib/task-pending.ts";
import { taskErrorToast } from "@/components/tasks/task-errors.ts";
import { Subtasks } from "./task-subtasks.tsx";
import { TaskMeeting } from "@/components/meetings/event-recording.tsx";
import { TaskActivity } from "./task-activity.tsx";
import { DueField, PriorityField, StatusField } from "./task-fields.tsx";

const TITLE_MAX = 500;
const BODY_MAX = 20_000;

export function useSaveCalendarTask(id: string) {
  const client = useQueryClient();
  const base = updateCalendarTaskMutation(client, useMember().member.id);
  const queue = stableId(id);
  const update = useMutation({ ...base, scope: { id: `calendar-task:${queue}` } });
  return (change: CalendarTaskChange, settled?: () => void) => {
    const saved = update.mutateAsync({ id, ...change });
    void saved
      .catch((error: unknown) => taskErrorToast(error, "The task was not changed"))
      .finally(settled);
  };
}

/** Deletes the calendar's task, then `onDeleted`. */
export function useDeleteCalendarThisTask(id: string, onDeleted: () => void) {
  const remove = useDeleteCalendarTask();
  return {
    isPending: remove.isPending,
    run: () =>
      remove.mutate(id, {
        onSuccess: onDeleted,
        onError: (error) => taskErrorToast(error, "The task was not deleted"),
      }),
  };
}

/** The task's title, which saves when it loses focus. */
export function TaskHeading(props: {
  task: CalendarTask;
  onSave: (change: CalendarTaskChange) => void;
}) {
  const { task, onSave } = props;
  return <TitleField key={stableId(task.id)} task={task} onSave={(title) => onSave({ title })} />;
}

/** Under the title, as an issue reads: the description. */
export function TaskDescription(props: {
  task: CalendarTask;
  onSave: (change: CalendarTaskChange, settled?: () => void) => void;
}) {
  const { task, onSave } = props;
  return (
    <section aria-label="Description" className="flex flex-col gap-1">
      <h3 className="flex h-6 items-center gap-1.5 text-sm text-muted-foreground">
        <IconDescription aria-hidden className="size-3.5" />
        Description
      </h3>
      <BodyField key={stableId(task.id)} task={task} onSave={(body) => onSave({ body })} />
    </section>
  );
}

/** After the details: the subtasks, then what happened to the task. */
export function TaskFollowUp(props: {
  task: CalendarTask;
  onSave: (change: CalendarTaskChange, settled?: () => void) => void;
}) {
  return (
    <>
      <Subtasks task={props.task} onSave={props.onSave} />
      <TaskActivity task={props.task} />
    </>
  );
}

function useDraft(saved: string) {
  const [draft, setDraft] = useState(saved);
  const [seen, setSeen] = useState(saved);
  const [editing, setEditing] = useState(false);
  if (saved !== seen && !editing) {
    setSeen(saved);
    setDraft(saved);
  }
  return {
    draft,
    setDraft,
    onFocus: () => setEditing(true),
    done: () => {
      setEditing(false);
      setSeen(saved);
    },
  };
}

function TitleField(props: { task: CalendarTask; onSave: (title: string) => void }) {
  const { draft, setDraft, onFocus, done } = useDraft(props.task.title);
  const commit = () => {
    done();
    const title = draft.trim();
    if (!title) return setDraft(props.task.title);
    if (title !== props.task.title) props.onSave(title);
  };
  return (
    <TextField
      aria-label="Title"
      maxLength={TITLE_MAX}
      value={draft}
      onChange={setDraft}
      className="-mx-1.5 min-w-0"
    >
      <Input
        plain
        autoComplete="off"
        className="h-9 w-full rounded-md px-1.5 text-lg font-medium hover:bg-hover focus:bg-hover"
        onFocus={onFocus}
        onBlur={commit}
        onKeyDown={(event) =>
          event.key === "Enter" && !event.nativeEvent.isComposing && event.currentTarget.blur()
        }
      />
    </TextField>
  );
}

function BodyField(props: { task: CalendarTask; onSave: (body: string | null) => void }) {
  const { draft, setDraft, onFocus, done } = useDraft(props.task.body ?? "");
  return (
    <Textarea
      plain
      aria-label="Description"
      maxLength={BODY_MAX}
      placeholder="Add description"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      className="-mx-1.5 field-sizing-content min-h-8 w-[calc(100%+--spacing(3))] resize-none rounded-md px-1.5 py-1.5 text-sm placeholder:text-muted-foreground hover:bg-hover focus:bg-hover sm:px-1.5"
      onFocus={onFocus}
      onBlur={() => {
        done();
        const body = draft.trim() || null;
        if (body !== (props.task.body ?? null)) props.onSave(body);
      }}
    />
  );
}

export function TaskDetails(props: {
  task: CalendarTask;
  onSave: (change: CalendarTaskChange) => void;
}) {
  const { task, onSave } = props;
  return (
    <section aria-label="Details" className="flex flex-col gap-0.5">
      <StatusField task={task} onSave={onSave} />
      <DueField task={task} onSave={onSave} />
      <PriorityField task={task} onSave={onSave} />
      <TaskMeeting taskId={task.id} />
    </section>
  );
}
