import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCounts } from "@/hooks/use-mail.ts";
import { useOptimisticSearch } from "@/hooks/use-optimistic-search.ts";

const LANES = [
  { id: "all", label: "All" },
  { id: "needs_reply", label: "Needs reply" },
  { id: "waiting_on_them", label: "Awaiting reply" },
] as const;

type Lane = Exclude<(typeof LANES)[number]["id"], "all">;

/**
 * The Inbox's lanes, beside its title: all of it, what needs your reply and what awaits
 * theirs, each lane with how many threads it holds in the mailbox shown. They were sidebar rows;
 * as views of one list they sit on the list itself.
 */
export function LaneToggle({ mailbox }: { mailbox: string | undefined }) {
  const [lane, setLane] = useOptimisticSearch("lane");
  const counts = useCounts().data?.counts ?? [];
  const total = (id: Lane) =>
    counts
      .filter((c) => !mailbox || c.mailboxId === mailbox)
      .reduce((sum, c) => sum + c.lanes[id], 0);
  return (
    <div className="flex w-0 min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
      <ToggleGroup
        aria-label="Lanes"
        size="xs"
        disallowEmptySelection
        selectedKeys={[lane ?? "all"]}
        onSelectionChange={(keys) => {
          const [next] = [...keys];
          if (next) setLane(next === "all" ? null : String(next));
        }}
        className="shrink-0 *:whitespace-nowrap"
      >
        {LANES.map((each) => {
          const count = each.id === "all" ? 0 : total(each.id);
          return (
            <ToggleGroupItem key={each.id} id={each.id}>
              {each.label}
              {count > 0 && <span className="text-muted-foreground tabular-nums">{count}</span>}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </div>
  );
}
