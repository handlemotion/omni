import { mailboxName } from "@omni/client";
import { useState, type CSSProperties } from "react";
import { MailboxAvatar } from "@/components/avatar/mailbox-avatar";
import { Button } from "@/components/ui/button";
import { GridList, GridListItem } from "@/components/ui/grid-list";
import { Input } from "@/components/ui/input";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { SearchField } from "@/components/ui/search-field";
import { useAccounts } from "@/hooks/use-accounts.ts";
import { useMember } from "@/hooks/use-session.ts";

const FACES = 3;
const countOf = (count: number) => `${count} ${count === 1 ? "account" : "accounts"}`;
const sized = (px: number) => ({ "--avatar-size": `${px}px` }) as CSSProperties;

/** Which email accounts the lists show, in the top bar: every one until some are unticked. */
export function AccountsFilter() {
  const { accounts, shown, show } = useAccounts();
  const { user } = useMember();
  const [query, setQuery] = useState("");
  if (accounts.length === 0) return null;
  const nameOf = (account: (typeof accounts)[number]) =>
    mailboxName(account, user.name || user.email);
  const needle = query.trim().toLowerCase();
  const matching = accounts.filter(
    (account) =>
      !needle ||
      nameOf(account).toLowerCase().includes(needle) ||
      account.address.toLowerCase().includes(needle),
  );
  const pick = (keys: "all" | Set<unknown>) => {
    const next = new Set(shown.map((account) => account.id));
    for (const { id } of matching) {
      if (keys === "all" || keys.has(id)) next.add(id);
      else next.delete(id);
    }
    show(next);
  };
  return (
    <PopoverTrigger onOpenChange={(open) => !open && setQuery("")}>
      <Button
        intent="outline"
        className="gap-x-1.5 ps-2 pe-3"
        aria-label={`Accounts, ${countOf(shown.length)} shown`}
      >
        <span className="flex items-center -space-x-1">
          {shown.slice(0, FACES).map((account) => (
            <MailboxAvatar
              key={account.id}
              mailbox={account}
              name={nameOf(account)}
              className="bg-muted text-foreground outline-0 ring-1 ring-(--btn-bg)"
              style={sized(16)}
            />
          ))}
        </span>
        <span className="tabular-nums">{countOf(shown.length)}</span>
      </Button>
      <Popover
        aria-label="Accounts"
        placement="bottom end"
        offset={9}
        className="w-72 max-w-[calc(100vw-16px)] overflow-hidden"
      >
        <SearchField
          aria-label="Filter accounts"
          value={query}
          onChange={setQuery}
          autoFocus
          className="border-b px-4"
        >
          <Input plain size="lg" placeholder={`Filter ${countOf(accounts.length)}…`} />
        </SearchField>
        <GridList
          aria-label="Accounts"
          selectionMode="multiple"
          selectionBehavior="toggle"
          selectedKeys={shown.map((account) => account.id)}
          onSelectionChange={pick}
          className="min-h-0 flex-1 overflow-y-auto bg-transparent px-1 py-1"
        >
          {matching.map((account) => (
            <GridListItem
              key={account.id}
              id={account.id}
              textValue={account.address}
              className="h-8 gap-2.5 rounded-sm px-2.5 hover:bg-accent focus-visible:bg-accent"
            >
              <MailboxAvatar
                mailbox={account}
                name={nameOf(account)}
                className="bg-muted text-foreground outline-0"
                style={sized(18)}
              />
              <span className="min-w-0 truncate">{account.address}</span>
            </GridListItem>
          ))}
        </GridList>
      </Popover>
    </PopoverTrigger>
  );
}
