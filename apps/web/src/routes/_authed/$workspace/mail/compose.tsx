import { createFileRoute } from "@tanstack/react-router";
import { ComposePage } from "../../../../components/compose/compose-page.tsx";
import { composeSearch } from "../../../../lib/search-params.ts";

/** New mail, on its own page. `?mailbox=&to=&subject=` prefill it (deep links). */
export const Route = createFileRoute("/_authed/$workspace/mail/compose")({
  validateSearch: composeSearch,
  component: Compose,
});

function Compose() {
  const search = Route.useSearch();
  return (
    <ComposePage initial={{ mailboxId: search.mailbox, to: search.to, subject: search.subject }} />
  );
}
