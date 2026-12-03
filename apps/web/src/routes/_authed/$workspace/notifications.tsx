import { createFileRoute } from "@tanstack/react-router";
import { NotificationsPage } from "../../../components/shell/notifications.tsx";

/** Notifications, a page of their own (in a tab of their own on a wider screen). */
export const Route = createFileRoute("/_authed/$workspace/notifications")({
  component: NotificationsPage,
});
