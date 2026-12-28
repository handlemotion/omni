import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { IconPlus } from "@/components/icons/central";
import { LabelDialogs, useOpenLabelMenu, type LabelDialog } from "@/components/inbox/label-menu";
import { Button } from "@/components/ui/button";
import { Link } from "@/components/ui/link";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { workspaceHref } from "@/lib/workspaces.ts";
import { useMailViews } from "./mail-views";

/** Mail's views as tabs in a phone's top bar, scrolling sideways when they don't fit. */
export function MailTabs() {
  const workspace = useWorkspaceSlug();
  const navigate = useNavigate();
  const { views: places, own, current } = useMailViews();
  const views = [...places, ...own];
  const [dialog, setDialog] = useState<LabelDialog | null>(null);
  const openLabelMenu = useOpenLabelMenu(setDialog);
  const strip = useRef<HTMLDivElement>(null);
  const shown = views.some((view) => view.id === current);
  useEffect(() => {
    if (!shown) return;
    strip.current
      ?.querySelector("[aria-current=page]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current, shown]);
  return (
    <nav aria-label="Mail" className="flex min-w-0 items-center gap-0.5">
      <div
        ref={strip}
        className="flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain"
        onWheel={(event) => {
          if (!event.deltaX) event.currentTarget.scrollLeft += event.deltaY;
        }}
      >
        {views.map((view) => {
          const isCurrent = view.id === current;
          const { label } = view;
          return (
            <div
              key={view.id}
              onContextMenu={label ? (event) => openLabelMenu(event, label) : undefined}
              className={`flex shrink-0 items-center rounded-full ${isCurrent ? "bg-accent" : "hover:bg-hover"}`}
            >
              <Link
                href={workspaceHref(workspace, view.place)}
                aria-current={isCurrent ? "page" : undefined}
                className="flex h-8 max-w-48 items-center gap-1.5 rounded-full px-3 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-offset-[-2px] aria-[current=page]:text-foreground"
              >
                <span className="truncate">{view.name}</span>
                {!!view.count && (
                  <span className="text-subtle-foreground tabular-nums">
                    {view.count > 99 ? "99+" : view.count}
                  </span>
                )}
              </Link>
            </div>
          );
        })}
      </div>
      <Button
        intent="ghost"
        size="sq-md"
        aria-label="New view"
        onPress={() => setDialog({ kind: "new", parentId: null })}
      >
        <IconPlus />
      </Button>
      <LabelDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        onDeleted={(id) => {
          if (id === current) void navigate({ href: workspaceHref(workspace, "/mail/inbox") });
        }}
      />
    </nav>
  );
}
