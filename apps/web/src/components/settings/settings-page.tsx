import { useRef, type ReactNode } from "react";
import { TopFade, useSlidingFade } from "@/components/ui/top-fade";
import type { SettingsPageId } from "@/hooks/use-settings.ts";
import { ProfilePage, SecurityPage } from "./account-pages";
import { AccountsPage } from "./accounts-page";
import { BillingPage } from "./billing-page";
import { ForwardingPage } from "./forwarding-page";
import { SettingsPageHeader } from "./kit/settings-layout";
import { InboxesPage, SharedMailboxesPage } from "./mailbox-pages";
import { NotificationsPage } from "./notification-pages";
import { WokSettingsKitProvider } from "./settings-kit-provider";
import { ACCOUNT_PAGES, type PageDefinition, WORKSPACE_PAGES } from "./settings-pages";
import { GeneralPage, PeoplePage } from "./workspace-pages";

const BODIES: Record<SettingsPageId, () => ReactNode> = {
  profile: () => <ProfilePage />,
  accounts: () => <AccountsPage />,
  security: () => <SecurityPage />,
  notifications: () => <NotificationsPage />,
  forwarding: () => <ForwardingPage />,
  general: () => <GeneralPage />,
  people: () => <PeoplePage />,
  inboxes: () => <InboxesPage />,
  shared: () => <SharedMailboxesPage />,
  billing: () => <BillingPage />,
};

const ALL_PAGES = [...ACCOUNT_PAGES, ...WORKSPACE_PAGES];
const [DEFAULT_PAGE] = ACCOUNT_PAGES as [PageDefinition, ...PageDefinition[]];

/**
 * Centered SettingsKit islands. The pages are listed in the sidebar (`SettingsNav`); on a phone
 * they are tabs in the top bar (`SettingsTabs`), which these scroll behind under `TopFade`.
 */
export function SettingsPage({ page }: { page: SettingsPageId }) {
  const current = ALL_PAGES.find((p) => p.id === page) ?? DEFAULT_PAGE;
  const scroller = useRef<HTMLDivElement>(null);
  const fade = useSlidingFade(scroller);

  return (
    <WokSettingsKitProvider>
      <section className="wok-settings relative flex min-h-0 min-w-0 flex-1 flex-col max-md:-mt-[calc(2*var(--spacing-bar))]">
        <div
          ref={scroller}
          className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain max-md:pt-[calc(2*var(--spacing-bar))]"
        >
          <div className="mx-auto w-full max-w-148 px-6 pt-8 pb-16 md:px-10">
            <SettingsPageHeader title={current.title} />
            {BODIES[current.id]()}
          </div>
        </div>
        <div className="md:hidden">
          <TopFade {...fade} />
        </div>
      </section>
    </WokSettingsKitProvider>
  );
}
