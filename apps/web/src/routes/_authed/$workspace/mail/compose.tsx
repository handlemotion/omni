import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { openCompose } from "../../../../hooks/use-compose-pane.ts";
import { composeSearch } from "../../../../lib/search-params.ts";

/** A link to new mail: the Inbox with the composer open. `?mailbox=&to=&subject=` prefill it. */
export const Route = createFileRoute("/_authed/$workspace/mail/compose")({
  validateSearch: composeSearch,
  component: Compose,
});

function Compose() {
  const { mailbox, to, subject } = Route.useSearch();
  const { workspace } = Route.useParams();
  const navigate = Route.useNavigate();
  useEffect(() => {
    openCompose({ mailboxId: mailbox, to: to?.split(/[,;\s]+/).filter(Boolean), subject });
    void navigate({
      to: "/$workspace/mail/inbox",
      params: { workspace },
      search: {},
      replace: true,
    });
  }, [mailbox, to, subject, workspace, navigate]);
  return null;
}
