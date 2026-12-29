import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { IconChevronLeft } from "@/components/icons/central";
import {
  type PageDefinition,
  useAccountPages,
  useWorkspacePages,
} from "@/components/settings/settings-pages";
import { Button } from "@/components/ui/button";
import { Link } from "@/components/ui/link";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { settingsBackHref } from "@/hooks/use-settings.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { workspaceHref } from "@/lib/workspaces.ts";

function TabPill({
  page,
  isCurrent,
  workspace,
}: {
  page: PageDefinition;
  isCurrent: boolean;
  workspace: string;
}) {
  return (
    <div
      className={`flex shrink-0 items-center rounded-full ${isCurrent ? "bg-accent" : "hover:bg-hover"}`}
    >
      <Link
        href={workspaceHref(workspace, `/settings/${page.id}`)}
        aria-current={isCurrent ? "page" : undefined}
        className="flex h-8 max-w-48 items-center gap-1.5 rounded-full px-3 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-offset-[-2px] aria-[current=page]:text-foreground"
      >
        <span className="truncate">{page.title}</span>
      </Link>
    </div>
  );
}

/**
 * Settings pages as pill tabs in a phone's top bar: a circular back button at the left, the single
 * Account tab, a hairline divider, and the workspace tabs. Mirrors `MailTabs`' pill styling.
 */
export function SettingsTabs() {
  const workspace = useWorkspaceSlug();
  const navigate = useNavigate();
  const accountPages = useAccountPages();
  const workspacePages = useWorkspacePages();
  const current = useLocation({
    select: (location) => location.pathname.split("/")[3] ?? "profile",
  });
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current
      ?.querySelector("[aria-current=page]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  return (
    <nav aria-label="Settings" className="flex min-w-0 items-center gap-1.5">
      <TooltipTrigger>
        <Button
          intent="ghost"
          size="sq-md"
          aria-label="Back to mail"
          onPress={() => void navigate({ href: settingsBackHref() })}
        >
          <IconChevronLeft />
        </Button>
        <Tooltip>Back</Tooltip>
      </TooltipTrigger>
      <div
        ref={strip}
        className="flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain"
        onWheel={(event) => {
          if (!event.deltaX) event.currentTarget.scrollLeft += event.deltaY;
        }}
      >
        {accountPages.map((page) => (
          <TabPill
            key={page.id}
            page={page}
            isCurrent={current === page.id}
            workspace={workspace}
          />
        ))}
        <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
        {workspacePages.map((page) => (
          <TabPill
            key={page.id}
            page={page}
            isCurrent={current === page.id}
            workspace={workspace}
          />
        ))}
      </div>
    </nav>
  );
}
