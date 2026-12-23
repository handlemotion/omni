import { mailboxName } from "@omni/client";
import { useNavigate } from "@tanstack/react-router";
import { IconX } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { useLabels } from "@/hooks/use-labels.ts";
import { useMailboxes } from "@/hooks/use-mail.ts";
import { useMember } from "@/hooks/use-session.ts";
import { activeCount, CLEARED, type ListFilters } from "@/lib/thread-filters.ts";

type Patch = Partial<ListFilters>;

function useFilterPatch() {
  const navigate = useNavigate();
  return (patch: Patch) =>
    void navigate({
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        ...Object.fromEntries(
          Object.entries(patch).map(([key, value]) => [
            key,
            Array.isArray(value) && value.length === 0 ? undefined : value,
          ]),
        ),
      }),
      replace: true,
    } as never);
}

const without = (values: string[] | undefined, value: string) =>
  (values ?? []).filter((candidate) => candidate !== value);

function Dot({ color }: { color: string }) {
  return (
    <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
  );
}

function useMailboxChoices() {
  const { user } = useMember();
  const you = user.name || user.email;
  return (useMailboxes().data ?? []).map((mailbox) => ({
    id: mailbox.id,
    name: mailboxName(mailbox, you),
    kind: mailbox.kind,
  }));
}

const shortDay = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function rangeText({ after, before }: ListFilters) {
  if (after && before) return `${shortDay(after)} – ${shortDay(before)}`;
  if (after) return `Since ${shortDay(after)}`;
  return before ? `Until ${shortDay(before)}` : "";
}

function Chip(props: { label: string; dot?: string | undefined; onRemove: () => void }) {
  return (
    <span className="flex h-6 max-w-60 items-center gap-1.5 rounded-full bg-muted ps-2.5 pe-1 text-xs text-foreground">
      {props.dot && <Dot color={props.dot} />}
      <span className="min-w-0 truncate">{props.label}</span>
      <button
        type="button"
        aria-label={`Remove ${props.label}`}
        onClick={props.onRemove}
        className="grid size-4 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <IconX className="size-3" />
      </button>
    </span>
  );
}

/** What is filtered, under the header: a removable chip for each, and Clear for all. */
export function ThreadFilterChips({ filter }: { filter: ListFilters }) {
  const apply = useFilterPatch();
  const labels = useLabels().data ?? [];
  const mailboxes = useMailboxChoices();
  if (activeCount(filter) === 0) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-1.5 px-5.5 pb-2 md:px-10"
      aria-label="Active filters"
    >
      {filter.labels?.map((id) => {
        const label = labels.find((candidate) => candidate.id === id);
        return (
          <Chip
            key={`label-${id}`}
            label={label?.name ?? "Label"}
            dot={label?.color ?? undefined}
            onRemove={() => apply({ labels: without(filter.labels, id) })}
          />
        );
      })}
      {filter.from?.map((address) => (
        <Chip
          key={`from-${address}`}
          label={`From ${address}`}
          onRemove={() => apply({ from: without(filter.from, address) })}
        />
      ))}
      {filter.mailboxes?.map((id) => (
        <Chip
          key={`mailbox-${id}`}
          label={mailboxes.find((box) => box.id === id)?.name ?? "Mailbox"}
          onRemove={() => apply({ mailboxes: without(filter.mailboxes, id) })}
        />
      ))}
      {filter.unread && <Chip label="Unread" onRemove={() => apply({ unread: undefined })} />}
      {filter.attachments && (
        <Chip label="Has attachments" onRemove={() => apply({ attachments: undefined })} />
      )}
      {(filter.after || filter.before) && (
        <Chip
          label={rangeText(filter)}
          onRemove={() => apply({ after: undefined, before: undefined })}
        />
      )}
      <Button size="sm" intent="plain" onPress={() => apply(CLEARED)}>
        Clear
      </Button>
    </div>
  );
}
