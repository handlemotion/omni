import { opensFull, WARM_NEWEST } from "@omni/mail-core/display";
import type { Mailbox } from "./api.ts";

export { opensFull, WARM_NEWEST };

/**
 * What a mailbox is called: its label ("Work"), else you for your personal one and its local
 * part for a shared one.
 */
export function mailboxName(
  mailbox: Pick<Mailbox, "kind" | "address"> & { label?: string | null },
  you: string,
) {
  if (mailbox.label) return mailbox.label;
  if (mailbox.kind === "personal") return you;
  const local = mailbox.address.split("@")[0] ?? mailbox.address;
  return local.charAt(0).toUpperCase() + local.slice(1);
}
