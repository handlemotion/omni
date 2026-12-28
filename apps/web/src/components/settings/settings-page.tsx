import { useRef, type ReactNode } from "react";
import { TopFade, useSlidingFade } from "@/components/ui/top-fade";
import type { SettingsPageId } from "@/hooks/use-settings.ts";
import { AccountPage } from "./account-pages";
import { BillingPage } from "./billing-page";
import { SettingsPageHeader } from "./kit/settings-layout";
import { InboxesPage } from "./mailbox-pages";
import { ACCOUNT_PAGE, WORKSPACE_PAGES } from "./settings-pages";
import { GeneralPage, PeoplePage } from "./workspace-pages";

const BODIES: Record<SettingsPageId, () => ReactNode> = {
  account: () => <AccountPage />,
  general: () => <GeneralPage />,
  people: () => <PeoplePage />,
  inboxes: () => <InboxesPage />,
  billing: () => <BillingPage />,
};

const ALL_PAGES = [ACCOUNT_PAGE, ...WORKSPACE_PAGES];

/**
 * Centered settings islands scrolling behind the top tabs bar under `TopFade`.
 * Navigation lives in `SettingsTabs` in the top bar; there is no sidebar.
 */
export function SettingsPage({ page }: { page: SettingsPageId }) {
  const current = ALL_PAGES.find((p) => p.id === page) ?? ACCOUNT_PAGE;
  const scroller = useRef<HTMLDivElement>(null);
  const fade = useSlidingFade(scroller);

  return (
    <section className="relative -mt-[calc(2*var(--spacing-bar))] flex min-h-0 min-w-0 flex-1 flex-col md:-mt-bar">
      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain pt-[calc(2*var(--spacing-bar))] md:pt-bar"
      >
        <div className="mx-auto w-full max-w-160 px-6 pt-8 pb-16 md:px-12">
          <SettingsPageHeader title={current.title} />
          {BODIES[current.id]()}
        </div>
      </div>
      <TopFade {...fade} />
    </section>
  );
}
