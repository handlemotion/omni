import type { CalendarTask, CalendarTaskChange } from "@/lib/calendar-tasks.ts";
import { dayOf, dueAtOf } from "@omni/client";
import { parseDate, type CalendarDate } from "@internationalized/date";
import { useState, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components/Button";
import { Group } from "react-aria-components/Group";
import { cn } from "cn";
import {
  IconCalendar,
  IconCircle,
  IconCircleAlert,
  IconCircleCheck,
  IconCircleDashed,
  IconCircleHalf,
  IconCircleX,
  IconMinus,
  IconSignalHigh,
  IconSignalLow,
  IconSignalMedium,
} from "@/components/icons/central";
import { Button, buttonStyles } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Menu, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { DAY_YEAR } from "@/lib/dates.ts";
import { isClosed, statusOf, type TaskPriority, type TaskStatus } from "@/lib/task-status.ts";

type Glyph = typeof IconCircle;

/** Each status: its name, its glyph and the colour the glyph takes. */
export const STATUSES: Record<TaskStatus, { label: string; icon: Glyph; tone: string }> = {
  backlog: { label: "Backlog", icon: IconCircleDashed, tone: "text-muted-foreground" },
  todo: { label: "To do", icon: IconCircle, tone: "text-muted-foreground" },
  in_progress: { label: "In progress", icon: IconCircleHalf, tone: "text-warning" },
  done: { label: "Done", icon: IconCircleCheck, tone: "text-success" },
  cancelled: { label: "Cancelled", icon: IconCircleX, tone: "text-muted-foreground" },
};
const STATUS_ORDER: TaskStatus[] = ["backlog", "todo", "in_progress", "done", "cancelled"];

const NO_PRIORITY = "none";
type PriorityKey = TaskPriority | typeof NO_PRIORITY;

/** Each priority, most first, then none. */
export const PRIORITIES: Record<PriorityKey, { label: string; icon: Glyph }> = {
  urgent: { label: "Urgent", icon: IconCircleAlert },
  high: { label: "High", icon: IconSignalHigh },
  medium: { label: "Medium", icon: IconSignalMedium },
  low: { label: "Low", icon: IconSignalLow },
  none: { label: "No priority", icon: IconMinus },
};
const PRIORITY_ORDER: PriorityKey[] = ["urgent", "high", "medium", "low", NO_PRIORITY];

/** A status's glyph in its colour: wrapped, so a button's icon colour does not take it over. */
export function StatusIcon(props: { status: TaskStatus; className?: string }) {
  const { icon: Icon, tone } = STATUSES[props.status];
  return (
    <span aria-hidden className={cn("flex shrink-0", tone, props.className)}>
      <Icon className="size-3.5" />
    </span>
  );
}

/** A label and its value, one row of the task's details. */
export function PropertyRow(props: { label: string; children: ReactNode }) {
  return (
    <div className="group/property flex min-h-7.5 items-center gap-3">
      <span className="w-28 shrink-0 truncate text-sm text-muted-foreground">{props.label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-1">{props.children}</div>
    </div>
  );
}

export function StatusField(props: {
  task: CalendarTask;
  onSave: (change: CalendarTaskChange) => void;
}) {
  const status = statusOf(props.task);
  return (
    <PropertyRow label="Status">
      <MenuTrigger>
        <Button intent="property" size="property" aria-label={`Status: ${STATUSES[status].label}`}>
          <StatusIcon status={status} />
          <span className="truncate">{STATUSES[status].label}</span>
        </Button>
        <Menu
          placement="bottom start"
          aria-label="Status"
          selectionMode="single"
          selectedKeys={[status]}
        >
          {STATUS_ORDER.map((id) => {
            const { icon: ItemIcon, label, tone } = STATUSES[id];
            return (
              <MenuItem
                key={id}
                id={id}
                textValue={label}
                onAction={() => id !== status && props.onSave({ status: id, done: isClosed(id) })}
              >
                <ItemIcon className={tone} />
                <MenuLabel>{label}</MenuLabel>
              </MenuItem>
            );
          })}
        </Menu>
      </MenuTrigger>
    </PropertyRow>
  );
}

export function PriorityField(props: {
  task: CalendarTask;
  onSave: (change: CalendarTaskChange) => void;
}) {
  const current: PriorityKey = props.task.priority ?? NO_PRIORITY;
  const { icon: Icon, label } = PRIORITIES[current];
  const set = current !== NO_PRIORITY;
  return (
    <PropertyRow label="Priority">
      <MenuTrigger>
        <Button
          intent={set ? "property" : "property-plain"}
          size="property"
          data-empty={set ? undefined : ""}
          aria-label={set ? `Priority: ${label}` : "Set priority"}
        >
          <Icon />
          <span className="truncate">{set ? label : "Set priority"}</span>
        </Button>
        <Menu
          placement="bottom start"
          aria-label="Priority"
          selectionMode="single"
          selectedKeys={[current]}
        >
          {PRIORITY_ORDER.map((id) => {
            const { icon: ItemIcon, label: itemLabel } = PRIORITIES[id];
            return (
              <MenuItem
                key={id}
                id={id}
                textValue={itemLabel}
                onAction={() =>
                  id !== current && props.onSave({ priority: id === NO_PRIORITY ? null : id })
                }
              >
                <ItemIcon />
                <MenuLabel>{itemLabel}</MenuLabel>
              </MenuItem>
            );
          })}
        </Menu>
      </MenuTrigger>
    </PropertyRow>
  );
}

export function DueField(props: {
  task: CalendarTask;
  onSave: (change: CalendarTaskChange) => void;
}) {
  const [open, setOpen] = useState(false);
  const day = dayOf(props.task.dueAt) || null;
  const save = (next: string | null) => {
    if (next !== day) props.onSave({ dueAt: dueAtOf(next ?? "") });
  };
  const clear = day && (
    <Button
      intent="plain"
      size="sm"
      className="w-full"
      onPress={() => {
        setOpen(false);
        save(null);
      }}
    >
      Clear date
    </Button>
  );
  return (
    <PropertyRow label="Due date">
      <DatePicker
        aria-label="Due date"
        value={day ? parseDate(day) : null}
        isOpen={open}
        onOpenChange={setOpen}
        onChange={(next: CalendarDate | null) => save(next?.toString() ?? null)}
        popover={{ placement: "bottom start", footer: clear }}
        className="min-w-0"
      >
        <Group className="flex">
          <AriaButton
            data-empty={day ? undefined : ""}
            className={buttonStyles({ intent: "property-plain", size: "property" })}
          >
            <IconCalendar />
            <span className="truncate tabular-nums">
              {day ? DAY_YEAR.format(new Date(`${day}T00:00`)) : "Set due date"}
            </span>
          </AriaButton>
        </Group>
      </DatePicker>
    </PropertyRow>
  );
}
