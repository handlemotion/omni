import { createFileRoute } from "@tanstack/react-router";
import { Onboarding } from "../../components/onboarding/onboarding.tsx";
import { billingQuery } from "../../lib/billing.ts";
import { leaveWorkspace } from "../../lib/current-workspace.ts";
import { requireOnboarding } from "../../lib/guards.ts";
import { waitForActiveWorkspace } from "../../lib/workspaces.ts";

export const Route = createFileRoute("/_authed/onboarding")({
  beforeLoad: async ({ context, preload }) => {
    leaveWorkspace(preload);
    if (!preload) await waitForActiveWorkspace();
    return requireOnboarding(context.queryClient, !preload);
  },
  loader: async ({ context }) => {
    const status = await requireOnboarding(context.queryClient);
    if (status.billing.enabled && status.organization) {
      await context.queryClient.fetchQuery({ ...billingQuery(), staleTime: 0 }).catch(() => {});
    }
  },
  component: Onboarding,
});
