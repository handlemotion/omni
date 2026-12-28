import type { CSSProperties, ReactNode } from "react";
import { Heading } from "@/components/ui/heading";
import { PageNav } from "@/components/shell/page-nav";
import type { SettingsPageId } from "@/hooks/use-settings.ts";
import { ProfilePage, SecurityPage, ShortcutsPage } from "./account-pages";
import { BillingPage } from "./billing-page";
import { AccountsPage } from "./accounts-page";
import { ForwardingPage } from "./forwarding-page";
import { SettingsPageHeader } from "./kit/settings-layout";
import { InboxesPage, SharedMailboxesPage } from "./mailbox-pages";
import { NotificationsPage } from "./notification-pages";
import { SidebarProvider } from "@/components/ui/sidebar";
import { SettingsNav } from "./settings-nav";
import { GeneralPage, PeoplePage } from "./workspace-pages";
import { type PageDefinition, useAccountPages, WORKSPACE_PAGES } from "./settings-pages";

const BODIES: Record<SettingsPageId, () => ReactNode> = {
  profile: () => <ProfilePage />,
  security: () => <SecurityPage />,
  shortcuts: () => <ShortcutsPage />,
  notifications: () => <NotificationsPage />,
  accounts: () => <AccountsPage />,
  forwarding: () => <ForwardingPage />,
  general: () => <GeneralPage />,
  people: () => <PeoplePage />,
  inboxes: () => <InboxesPage />,
  shared: () => <SharedMailboxesPage />,
  billing: () => <BillingPage />,
};

const [GENERAL] = WORKSPACE_PAGES as [PageDefinition, ...PageDefinition[]];

export function SettingsPage({ page }: { page: SettingsPageId }) {
  const account = useAccountPages();
  const current = [...account, ...WORKSPACE_PAGES].find((p) => p.id === page) ?? GENERAL;
  const title = current.id === "profile" ? "Profile" : current.title;

  return (
    <SidebarProvider
      isOpen
      className="h-[var(--shell-height,100svh)]"
      style={{ "--sidebar-width": "240px" } as CSSProperties}
    >
      <SettingsNav />
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-bar shrink-0 items-center gap-2 px-4 md:hidden">
          <PageNav />
          <Heading className="min-w-0 truncate text-md">{title}</Heading>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-160 px-6 pt-10 pb-16 md:px-12">
            <SettingsPageHeader title={title} />
            {BODIES[current.id]()}
          </div>
        </div>
      </section>
    </SidebarProvider>
  );
}
