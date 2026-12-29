import { createFileRoute, redirect } from "@tanstack/react-router";
import { SettingsPage } from "../../../../components/settings/settings-page.tsx";
import {
  isSettingsPage,
  lastSettingsPage,
  rememberSettingsPage,
  resolveSettingsPage,
} from "../../../../hooks/use-settings.ts";
import { billingQuery } from "../../../../lib/billing.ts";
import { googleAccountsQuery } from "../../../../lib/google-connection.ts";
import { icloudAccountsQuery } from "../../../../lib/icloud-connection.ts";
import { microsoftAccountsQuery } from "../../../../lib/microsoft-connection.ts";
import { signInEmailsQuery } from "../../../../lib/sign-in-emails.ts";

export const Route = createFileRoute("/_authed/$workspace/settings/$page")({
  beforeLoad: ({ params }) => {
    const resolved = resolveSettingsPage(params.page);
    if (!resolved || resolved !== params.page) {
      throw redirect({
        to: "/$workspace/settings/$page",
        params: { workspace: params.workspace, page: resolved ?? lastSettingsPage() },
        replace: true,
      });
    }
    rememberSettingsPage(resolved);
  },
  loader: ({ context, params }) => {
    if (params.page === "billing") return context.queryClient.ensureQueryData(billingQuery());
    if (params.page === "accounts") return context.queryClient.ensureQueryData(signInEmailsQuery());
    if (params.page === "inboxes")
      return Promise.all([
        context.queryClient.ensureQueryData(googleAccountsQuery()),
        context.queryClient.ensureQueryData(microsoftAccountsQuery()),
        context.queryClient.ensureQueryData(icloudAccountsQuery()),
        context.queryClient.ensureQueryData(signInEmailsQuery()),
      ]);
  },
  component: Page,
});

function Page() {
  const { page } = Route.useParams();
  return isSettingsPage(page) ? <SettingsPage page={page} /> : null;
}
