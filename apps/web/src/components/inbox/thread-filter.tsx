import { mailboxName } from "@omni/client";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useDeferredValue, useState } from "react";
import { IconFilter, IconX } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { GridList, GridListItem } from "@/components/ui/grid-list";
import { Input } from "@/components/ui/input";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { SearchField } from "@/components/ui/search-field";
import { useLabels } from "@/hooks/use-labels.ts";
import { useMailboxes } from "@/hooks/use-mail.ts";
import { useMember } from "@/hooks/use-session.ts";
import { sendersQuery } from "@/lib/mail-queries.ts";
import { activeCount, CLEARED, daysAgo, type ListFilters } from "@/lib/thread-filters.ts";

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

function Section(props: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1 border-b px-1 py-2 last:border-b-0">
      <h3 className="px-3 pt-1 pb-1 text-xs/4 text-muted-foreground">{props.title}</h3>
      {props.children}
    </section>
  );
}

const rowClass = "h-7.5 gap-2.5 rounded-sm px-2.5 hover:bg-accent focus-visible:bg-accent";

function Choices(props: {
  label: string;
  items: { id: string; name: string; dot?: string }[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <GridList
      aria-label={props.label}
      selectionMode="multiple"
      selectionBehavior="toggle"
      selectedKeys={props.selected}
      onSelectionChange={(keys) =>
        props.onChange(keys === "all" ? props.items.map((item) => item.id) : [...keys].map(String))
      }
      className="bg-transparent"
    >
      {props.items.map((item) => (
        <GridListItem key={item.id} id={item.id} textValue={item.name} className={rowClass}>
          {item.dot && <Dot color={item.dot} />}
          <span className="min-w-0 truncate">{item.name}</span>
        </GridListItem>
      ))}
    </GridList>
  );
}

function SenderChoices(props: { selected: string[]; onChange: (ids: string[]) => void }) {
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query.trim());
  const found = useQuery(sendersQuery(q)).data ?? [];
  const items = [
    ...props.selected.map((address) => ({ id: address, name: address })),
    ...found
      .filter((sender) => !props.selected.includes(sender.address))
      .map((sender) => ({
        id: sender.address,
        name: sender.name ? `${sender.name} · ${sender.address}` : sender.address,
      })),
  ].slice(0, 6);
  return (
    <>
      <SearchField aria-label="Search senders" value={query} onChange={setQuery} className="px-2">
        <Input size="sm" placeholder="Search senders…" />
      </SearchField>
      <Choices label="Senders" items={items} selected={props.selected} onChange={props.onChange} />
    </>
  );
}

const RANGES = [
  { label: "Any time", days: null },
  { label: "Last 7 days", days: 7 },
  { label: "Last 30 days", days: 30 },
] as const;

function DateRange(props: { filter: ListFilters; apply: (patch: Patch) => void }) {
  const { after, before } = props.filter;
  const preset = RANGES.find((range) =>
    range.days === null ? !after && !before : !before && after === daysAgo(range.days),
  );
  return (
    <div className="flex flex-col gap-2 px-2">
      <div className="flex flex-wrap gap-1.5">
        {RANGES.map((range) => (
          <Button
            key={range.label}
            size="sm"
            intent={preset === range ? "primary" : "outline"}
            aria-pressed={preset === range}
            onPress={() =>
              props.apply({
                after: range.days === null ? undefined : daysAgo(range.days),
                before: undefined,
              })
            }
          >
            {range.label}
          </Button>
        ))}
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <label className="flex flex-1 flex-col gap-1">
          From
          <input
            type="date"
            value={after ?? ""}
            max={before}
            onChange={(event) => props.apply({ after: event.target.value || undefined })}
            className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
          />
        </label>
        <label className="flex flex-1 flex-col gap-1">
          To
          <input
            type="date"
            value={before ?? ""}
            min={after}
            onChange={(event) => props.apply({ before: event.target.value || undefined })}
            className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
          />
        </label>
      </div>
    </div>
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

/** The header's Filter button: a popover of filters for this list, and how many are on. */
export function ThreadFilterButton({ filter }: { filter: ListFilters }) {
  const apply = useFilterPatch();
  const labels = useLabels().data ?? [];
  const mailboxes = useMailboxChoices();
  const count = activeCount(filter);
  return (
    <PopoverTrigger>
      <Button intent="outline" size="sm" aria-label={count ? `Filter, ${count} on` : "Filter"}>
        <IconFilter />
        Filter
        {count > 0 && <span className="tabular-nums">{count}</span>}
      </Button>
      <Popover
        aria-label="Filter"
        placement="bottom end"
        offset={9}
        className="w-80 max-w-[calc(100vw-16px)] overflow-y-auto"
      >
        {labels.length > 0 && (
          <Section title="Labels">
            <Choices
              label="Labels"
              items={labels.map((label) => ({
                id: label.id,
                name: label.name,
                dot: label.color ?? undefined,
              }))}
              selected={filter.labels ?? []}
              onChange={(ids) => apply({ labels: ids })}
            />
          </Section>
        )}
        <Section title="From">
          <SenderChoices selected={filter.from ?? []} onChange={(ids) => apply({ from: ids })} />
        </Section>
        <Section title="Show only">
          <Choices
            label="Show only"
            items={[
              { id: "unread", name: "Unread" },
              { id: "attachments", name: "Has attachments" },
            ]}
            selected={[
              ...(filter.unread ? ["unread"] : []),
              ...(filter.attachments ? ["attachments"] : []),
            ]}
            onChange={(ids) =>
              apply({
                unread: ids.includes("unread") ? true : undefined,
                attachments: ids.includes("attachments") ? true : undefined,
              })
            }
          />
        </Section>
        {mailboxes.length > 1 && (
          <Section title="Mailbox">
            <Choices
              label="Mailbox"
              items={mailboxes.map((box) => ({
                id: box.id,
                name: `${box.name} (${box.kind === "personal" ? "personal" : "shared"})`,
              }))}
              selected={filter.mailboxes ?? []}
              onChange={(ids) => apply({ mailboxes: ids })}
            />
          </Section>
        )}
        <Section title="Date">
          <DateRange filter={filter} apply={apply} />
        </Section>
      </Popover>
    </PopoverTrigger>
  );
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
    <div className="flex flex-wrap items-center gap-1.5 px-5.5 pb-2" aria-label="Active filters">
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
