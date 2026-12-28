import { mailboxName } from "@omni/client";
import { useState, type CSSProperties } from "react";
import { MailboxAvatar } from "@/components/avatar/mailbox-avatar";
import { IconCheck, IconMail } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { GridList, GridListItem, GridListSection } from "@/components/ui/grid-list";
import { Input } from "@/components/ui/input";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { SearchField } from "@/components/ui/search-field";
import { useAccounts } from "@/hooks/use-accounts.ts";
import { useMember } from "@/hooks/use-session.ts";

const FACES = 3;
const ALL_ACCOUNTS = "__all__";
const countOf = (count: number) => `${count} ${count === 1 ? "account" : "accounts"}`;
const sized = (px: number) => ({ "--avatar-size": `${px}px` }) as CSSProperties;

/** Which email account the lists show: all accounts or one account. `wide` fills the sidebar. */
export function AccountsFilter({ wide = false }: { wide?: boolean }) {
  const { accounts, shown, selectedId, select } = useAccounts();
  const { user } = useMember();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  if (accounts.length === 0) return null;
  const nameOf = (account: (typeof accounts)[number]) =>
    mailboxName(account, user.name || user.email);
  const needle = query.trim().toLowerCase();
  const showAllOption = accounts.length > 1 && (!needle || "all accounts".includes(needle));
  const matching = accounts.filter(
    (account) =>
      !needle ||
      nameOf(account).toLowerCase().includes(needle) ||
      account.address.toLowerCase().includes(needle),
  );
  const selectedKey =
    accounts.length === 1 ? (accounts[0]?.id ?? ALL_ACCOUNTS) : (selectedId ?? ALL_ACCOUNTS);
  const pick = (keys: "all" | Set<unknown>) => {
    const id = keys === "all" ? ALL_ACCOUNTS : [...keys][0];
    if (typeof id !== "string") return;
    select(id === ALL_ACCOUNTS ? null : id);
    setOpen(false);
    setQuery("");
  };
  return (
    <PopoverTrigger
      isOpen={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <Button
        intent="outline"
        className={`gap-x-1.5 ps-2 pe-3 ${wide ? "w-full shrink-0 rounded-[10px]" : ""}`}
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
        placement={wide ? "bottom start" : "bottom end"}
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
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[selectedKey]}
          onSelectionChange={pick}
          className="min-h-0 flex-1 overflow-y-auto bg-transparent px-1 py-1"
        >
          {showAllOption && (
            <GridListSection
              className={`divide-y-0 ${matching.length > 0 ? "-mx-1 mb-1 border-b px-1 pb-1" : ""}`}
            >
              <GridListItem
                id={ALL_ACCOUNTS}
                textValue="All accounts"
                className="h-8 gap-2.5 rounded-sm px-2.5 hover:bg-accent focus-visible:bg-accent"
              >
                {({ isSelected }) => (
                  <>
                    <span className="flex size-4.5 shrink-0 items-center justify-center text-muted-foreground">
                      <IconMail className="size-3.5" />
                    </span>
                    <span className="min-w-0 truncate">All accounts</span>
                    {isSelected && (
                      <IconCheck className="ms-auto size-3.5 shrink-0 text-foreground" />
                    )}
                  </>
                )}
              </GridListItem>
            </GridListSection>
          )}
          <GridListSection className="divide-y-0">
            {matching.map((account) => (
              <GridListItem
                key={account.id}
                id={account.id}
                textValue={account.address}
                className="h-8 gap-2.5 rounded-sm px-2.5 hover:bg-accent focus-visible:bg-accent"
              >
                {({ isSelected }) => (
                  <>
                    <MailboxAvatar
                      mailbox={account}
                      name={nameOf(account)}
                      className="shrink-0 bg-muted text-foreground outline-0"
                      style={sized(18)}
                    />
                    <span className="min-w-0 truncate">{account.address}</span>
                    {isSelected && (
                      <IconCheck className="ms-auto size-3.5 shrink-0 text-foreground" />
                    )}
                  </>
                )}
              </GridListItem>
            ))}
          </GridListSection>
        </GridList>
      </Popover>
    </PopoverTrigger>
  );
}
