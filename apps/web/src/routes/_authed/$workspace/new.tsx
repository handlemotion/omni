import { createFileRoute } from "@tanstack/react-router";
import { NewTab } from "../../../components/shell/new-tab.tsx";

/** A New tab: the index of what a tab can open. */
export const Route = createFileRoute("/_authed/$workspace/new")({
  component: NewTab,
});
