import { cn } from "cn";
import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef, type ComponentType } from "react";
import {
  IconCalendarFilled,
  IconFileTextFilled,
  IconFolderFilled,
  IconInboxFilled,
  IconMailFilled,
  IconMicrophoneFilled,
  IconPlus,
  IconSettingsFilled,
  IconX,
} from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Link } from "@/components/ui/link";
import { useSidebar } from "@/components/ui/sidebar";
import { PresenceStack } from "@/components/talk/presence-stack";
import { useNotifications } from "@/hooks/use-notifications.ts";
import { useShellTabs } from "@/hooks/use-shell-tabs.tsx";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { isPinnedHref } from "@/lib/shell-tabs.ts";
import { workspaceHref } from "@/lib/workspaces.ts";
import { CountBadge } from "./count-badge";
import { moduleOf, type ModuleId } from "./module-switcher";
import { NewTabMenu } from "./new-tab";

type Glyph = ComponentType<{ className?: string }>;

const MARKS: Record<ModuleId, Glyph> = {
  mail: IconMailFilled,
  files: IconFolderFilled,
  pages: IconFileTextFilled,
  calendar: IconCalendarFilled,
  meetings: IconMicrophoneFilled,
};

const MODULE_LABELS: Record<ModuleId, string> = {
  mail: "Mail",
  files: "Drive",
  pages: "Pages",
  calendar: "Calendar",
  meetings: "Meetings",
};

const MAIL_PLACES: Record<string, string> = {
  inbox: "Inbox",
  later: "Later",
  all: "All mail",
  drafts: "Drafts",
  sent: "Sent",
  trash: "Trash",
  spam: "Spam",
};

const LANES: Record<string, string> = {
  needs_reply: "Needs reply",
  waiting_on_them: "Awaiting reply",
};

/** A shell page that is not a module's: Notifications and Settings. */
export type ShellPlace = "notifications" | "settings";

/** The shell page a path shows, or undefined for a module's page. Paths are `/<workspace>/…`. */
export function shellPlaceOf(pathname: string) {
  const first = pathname.split("/")[2];
  const place: ShellPlace | undefined =
    first === "notifications" || first === "settings" ? first : undefined;
  return place;
}

/** What a tab at `href` shows: its page's name and mark. A mail folder is named for itself. */
export function tabTitle(href: string) {
  const url = new URL(href, "http://tab");
  const place = shellPlaceOf(url.pathname);
  if (place === "settings") return { label: "Settings", Mark: IconSettingsFilled as Glyph };
  const module = moduleOf(url.pathname);
  const folder = url.pathname.split("/")[3] ?? "";
  const lane = LANES[url.searchParams.get("lane") ?? ""];
  const label = module === "mail" ? (lane ?? MAIL_PLACES[folder] ?? "Mail") : MODULE_LABELS[module];
  const Mark: ComponentType<{ className?: string }> = MARKS[module];
  return { label, Mark };
}

const FLARE_START =
  "before:pointer-events-none before:absolute before:right-full before:bottom-0 before:size-[9px] before:[background:radial-gradient(circle_at_0_0,transparent_7.5px,var(--card-edge)_8px,var(--card-edge)_8.5px,transparent_9px),radial-gradient(circle_at_0_0,transparent_8px,var(--background)_8.5px)]";
const FLARE_END =
  "after:pointer-events-none after:absolute after:bottom-0 after:left-full after:size-[9px] after:[background:radial-gradient(circle_at_100%_0,transparent_7.5px,var(--card-edge)_8px,var(--card-edge)_8.5px,transparent_9px),radial-gradient(circle_at_100%_0,transparent_8px,var(--background)_8.5px)]";

const TAB =
  "group/tab relative flex h-10 w-44 min-w-32 shrink items-start rounded-t-xl border border-b-0 px-0.5";
const CURRENT = "border-card-edge bg-background text-foreground";
const IDLE = "border-transparent text-muted-foreground hover:text-foreground";
const FACE = "relative flex h-8 min-w-0 flex-1 items-center rounded-lg";
const LINK =
  "flex h-full min-w-0 flex-1 items-center gap-2 rounded-lg ps-2 pe-2 text-sm -outline-offset-2 focus-visible:outline-2";
const CLEAR_CLOSE = "pe-7.75";
const CLOSE = "absolute inset-y-0 end-px my-auto";

/**
 * The workspace's tabs, as a browser draws them, over the page's card on the window's material
 * (not on a phone, where the sidebar's foot switches modules), then +, a menu of the modules that
 * opens the one chosen in a new tab. Each tab is
 * a place: the page it shows, named for that page (a mail folder by its name, a module by its
 * own), with its mark and a close button at its far end (its ink as far from the tab's end as the mark's from its start, 12px; shown on the tab in front and on hover;
 * hidden, it leaves the label the room; shown, the label stops 4px short of it). A tab is 176px
 * and shrinks to 128px; past that the tabs scroll sideways, the one in front kept in view, with +
 * after them, and the teammates (Talk) then Notifications at the row's far end. Notifications are a
 * pinned tab: the inbox glyph alone with your unread count, a bare glyph when idle (its face a pill
 * on hover, as an idle tab's), drawn as the tab in front while its page shows, flush with the
 * card's right edge (no flare there, the card's corner square under it: `data-flush-end`). Its
 * page leaves the other tabs as they were. The strip is 1px taller than the row, so each tab's foot still reaches into the card,
 * and 10px longer at its end (given back before +), so the last tab's flare isn't clipped.
 *
 * The top row shares one line through every mark, 24px down, where the macOS traffic lights sit:
 * the sidebar's title row, these tabs, a right panel's header. The row is 46px (`h-title-row`):
 * a 44px bar 2px under the window's top, so the card starts at its foot, as a right panel's island
 * does under its own 44px header. A tab is 40px, its top 7px down and its foot 1px into the card,
 * with a hairline on top (transparent but on the tab in front); its 32px face sits right under
 * that hairline, centred on the line, so the label keeps 12px above it and the card's white below.
 * The hover is the face as a pill, clear of the card; close and + take `shell-hover` under the
 * pointer, as the shell's other bare buttons do.
 *
 * The tab in front is the card's white, joined to it as a browser draws tabs: top corners rounded
 * as the card's (8px), its sides the card's hairline, covering the card's edge under it, and at
 * its foot a flare each way into the card's top edge. A flare is a 9px square (the 8px curve and
 * the hairline), the ring centred on its corner away from the tab, so the ring meets the tab's
 * side in the flare's last column and the card's edge in its last row: white outside the ring,
 * the material inside. The first tab is flush with the card's left edge: no flare there, and the
 * card's corner under it goes square (`data-flush`, read by the card).
 */
export function ShellTabs() {
  const { isMobile } = useSidebar();
  const { tabs, selected, select, add, close } = useShellTabs();
  const pinned = useLocation({ select: (location) => isPinnedHref(location.href) });
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current
      ?.querySelector(`[data-tab="${CSS.escape(selected)}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selected, tabs.length]);
  if (isMobile) return null;
  return (
    <nav
      aria-label="Tabs"
      className="relative z-10 flex h-title-row min-w-0 shrink-0 items-end gap-1 **:[--btn-overlay:var(--color-shell-hover)]! **:aria-expanded:[--btn-bg:var(--color-shell-hover)]!"
    >
      <div
        ref={strip}
        className="-me-2.5 flex h-[calc(100%+1px)] min-w-0 items-end gap-1 self-start overflow-x-auto overflow-y-hidden pe-2.5"
      >
        {tabs.map((tab, at) => {
          const isCurrent = tab.id === selected && !pinned;
          const flush = at === 0;
          const { label, Mark } = tabTitle(tab.href);
          return (
            <div
              key={tab.id}
              data-tab={tab.id}
              data-flush={isCurrent && flush ? "" : undefined}
              className={cn(TAB, isCurrent ? [CURRENT, !flush && FLARE_START, FLARE_END] : IDLE)}
            >
              <span className={cn(FACE, !isCurrent && "group-hover/tab:bg-shell-hover")}>
                <Link
                  href={tab.href}
                  aria-current={isCurrent ? "page" : undefined}
                  onPress={() => select(tab.id, false)}
                  className={cn(
                    LINK,
                    isCurrent
                      ? CLEAR_CLOSE
                      : "group-focus-within/tab:pe-7.75 group-hover/tab:pe-7.75",
                  )}
                >
                  <Mark className="size-icon shrink-0" />
                  <span className="truncate">{label}</span>
                </Link>
                <Button
                  intent="plain"
                  size="sq-xs"
                  aria-label={`Close ${label}`}
                  onPress={() => close(tab.id)}
                  className={cn(
                    CLOSE,
                    !isCurrent && "opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100",
                  )}
                >
                  <IconX />
                </Button>
              </span>
            </div>
          );
        })}
      </div>
      <div className="-mb-px flex h-10 shrink-0 items-start border border-transparent pt-0">
        <NewTabMenu
          onOpen={add}
          trigger={
            <Button intent="plain" size="sq-md" aria-label="New tab">
              <IconPlus />
            </Button>
          }
        />
      </div>
      <div className="ms-auto flex h-full shrink-0 items-center pe-1 pt-0.5">
        <PresenceStack />
      </div>
      <PinnedTab isCurrent={pinned} />
    </nav>
  );
}

function PinnedTab({ isCurrent }: { isCurrent: boolean }) {
  const { unread } = useNotifications();
  const workspace = useWorkspaceSlug();
  return (
    <div className="flex h-[calc(100%+1px)] shrink-0 items-end self-start">
      <div
        data-flush-end={isCurrent ? "" : undefined}
        className={cn(TAB, "w-11 min-w-11 shrink-0", isCurrent ? [CURRENT, FLARE_START] : IDLE)}
      >
        <span className={cn(FACE, !isCurrent && "group-hover/tab:bg-shell-hover")}>
          <Link
            href={workspaceHref(workspace, "/notifications")}
            aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
            aria-current={isCurrent ? "page" : undefined}
            className={cn(LINK, "relative justify-center ps-0 pe-0")}
          >
            <IconInboxFilled className="size-icon shrink-0" />
            <CountBadge count={unread} className="pointer-events-none absolute end-0.5 top-0" />
          </Link>
        </span>
      </div>
    </div>
  );
}
