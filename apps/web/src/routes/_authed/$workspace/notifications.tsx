import { createFileRoute, redirect } from "@tanstack/react-router";
import { openNotificationsPanel } from "../../../hooks/use-notifications-panel.ts";

/** Notifications are a drawer, not a page: a link to their old page opens it over the Inbox. */
export const Route = createFileRoute("/_authed/$workspace/notifications")({
  beforeLoad: ({ params, preload }) => {
    if (!preload) openNotificationsPanel();
    throw redirect({ to: "/$workspace/mail/inbox", params, replace: true });
  },
});
