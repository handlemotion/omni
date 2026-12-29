import { ApiError } from "@omni/client";
import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { api, call } from "./api.ts";
import { withWorkspace } from "./current-workspace.ts";
import { desktop } from "./desktop.ts";
import { keys } from "./query-keys.ts";

/** `{ available, accounts: [{ mailboxId, address, status }] }`. */
export const microsoftAccountsQuery = () =>
  queryOptions({
    queryKey: keys.microsoftAccounts(),
    queryFn: ({ signal }) => call(api.connect.microsoft.$get(undefined, { init: { signal } })),
    refetchInterval: (query) => (query.state.data?.accounts.length ? 60_000 : false),
  });

/** Where Microsoft sends the browser back to: setup's inbox step, or Settings (the default). */
export type MicrosoftReturn = "onboarding" | "settings";

/**
 * Leaves for Microsoft's consent screen. Nothing after this runs: the page is gone. In the desktop
 * app the consent opens in the person's browser instead, and the Worker sends Microsoft's return
 * back to this window through the shell's `omni://open`.
 * `hint` is an address Microsoft should open on.
 */
export async function startMicrosoftConnect(from: MicrosoftReturn, hint?: string) {
  const url = new URL("/api/connect/microsoft/start", window.location.origin);
  if (from === "onboarding") url.searchParams.set("return", "onboarding");
  if (hint) url.searchParams.set("hint", hint);
  url.searchParams.set("place", "address");
  if (!desktop.isDesktop) {
    window.location.assign(withWorkspace(url.toString()));
    return;
  }
  url.searchParams.set("desktop", "1");
  const response = await fetch(withWorkspace(url.toString()), { credentials: "same-origin" });
  if (!response.ok) throw new ApiError(response.status, "could not start Outlook");
  const { url: consent } = (await response.json()) as { url: string };
  desktop.openOutside(consent);
}

/** The outcome Microsoft's return put in the address bar, if this load is one. */
export type MicrosoftOutcome =
  | { kind: "connected"; mailboxId: string | null }
  | { kind: "error"; reason: string };

export const readMicrosoftOutcome: (search: string) => MicrosoftOutcome | null = (search) => {
  const params = new URLSearchParams(search);
  const microsoft = params.get("microsoft");
  if (microsoft === "connected") return { kind: "connected", mailboxId: params.get("mailboxId") };
  if (microsoft === "error") return { kind: "error", reason: params.get("reason") ?? "failed" };
  return null;
};

/** What went wrong, in words, for each reason the Worker returns. */
export function microsoftErrorText(reason: string) {
  switch (reason) {
    case "denied":
      return "Outlook wasn't given access. Try again and allow Wok to read and send mail.";
    case "in_use":
      return "That Outlook account is already connected to another workspace, or its address belongs to a workspace you're not in.";
    case "expired":
      return "The sign-in took too long or was opened in another browser. Try again.";
    default:
      return "Outlook didn't connect. Try again in a moment.";
  }
}

/**
 * Refetches what connecting or disconnecting changed: every mail query, setup and the switcher.
 */
export const refreshAfterMicrosoft = (client: QueryClient) =>
  Promise.all([
    client.invalidateQueries({ queryKey: keys.mail() }),
    client.invalidateQueries({ queryKey: keys.onboarding() }),
    client.invalidateQueries({ queryKey: keys.workspaces() }),
  ]);

/** `mutate(mailboxId)`: no longer synced, the inbox removed. */
export const disconnectMicrosoftMutation = (client: QueryClient) =>
  mutationOptions({
    meta: { handlesError: true },
    mutationFn: (mailboxId: string) =>
      call(api.connect.microsoft[":mailboxId"].$delete({ param: { mailboxId } })),
    onSettled: () => refreshAfterMicrosoft(client),
  });
