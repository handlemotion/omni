import { PageBarActions } from "@/components/ui/button";
import { PresenceStack } from "@/components/talk/presence-stack";
import type { ReactNode } from "react";
import { PageNav } from "@/components/shell/page-nav";

export function StorageFrame(props: {
  /** The header's leading part: a heading, or breadcrumbs. */
  title: ReactNode;
  /** A short line after the title, as the mail lists' headers have. */
  caption?: ReactNode;
  actions?: ReactNode;
  /** False outside the app shell (a shared link's page). */
  sidebar?: boolean;
  /** A line under the header, for a page whose panes meet it (a record's details and tabs). */
  bordered?: boolean;
  children: ReactNode;
}) {
  const header = (toggle: ReactNode, inset: string) => (
    <header
      className={`flex h-bar shrink-0 items-center gap-2 px-4 ${inset} ${props.bordered ? "border-b" : ""}`}
    >
      {toggle}
      <div className="flex min-w-0 items-center">{props.title}</div>
      <span className="min-w-0 flex-1 truncate text-xs text-subtle-foreground">
        {props.caption}
      </span>
      <span className="flex shrink-0 max-md:hidden">
        <PresenceStack />
      </span>
      {props.actions && (
        <div className="flex shrink-0 items-center gap-1.5">
          <PageBarActions>{props.actions}</PageBarActions>
        </div>
      )}
    </header>
  );
  return (
    <section
      className={`relative flex min-h-0 min-w-0 flex-col ${props.sidebar === false ? "flex-1" : "h-svh"}`}
    >
      {props.sidebar === false ? header(null, "") : <ShellHeader header={header} />}
      {props.children}
    </section>
  );
}

function ShellHeader(props: { header: (toggle: ReactNode, inset: string) => ReactNode }) {
  return props.header(<PageNav />, "");
}
