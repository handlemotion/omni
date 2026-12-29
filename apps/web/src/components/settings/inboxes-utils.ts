const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);
const OUTLOOK_DOMAINS = new Set(["outlook.com", "hotmail.com", "live.com", "msn.com"]);
const ICLOUD_DOMAINS = new Set(["icloud.com", "me.com", "mac.com"]);

/** An inbox you have, or a Google, Outlook or iCloud address that could be one. */
export interface InboxRow {
  address: string;
  kind: "google" | "microsoft" | "icloud" | "hosted";
  /** Set once it syncs; a Google, Outlook or iCloud address without one is off. */
  mailboxId?: string;
  status?: string;
}

const domainOf = (address: string) => address.split("@")[1]?.toLowerCase() ?? "";

export const isGoogleAddress = (address: string, googleDomains: Set<string>) =>
  GMAIL_DOMAINS.has(domainOf(address)) || googleDomains.has(domainOf(address));

export const isMicrosoftAddress = (address: string, microsoftDomains: Set<string>) =>
  OUTLOOK_DOMAINS.has(domainOf(address)) || microsoftDomains.has(domainOf(address));

export const isIcloudAddress = (address: string, icloudDomains: Set<string>) =>
  ICLOUD_DOMAINS.has(domainOf(address)) || icloudDomains.has(domainOf(address));

function signInProvider(
  address: string,
  opts: {
    personalSpace: boolean;
    googleReady: boolean;
    microsoftReady: boolean;
    icloudReady: boolean;
    googleDomains: Set<string>;
    microsoftDomains: Set<string>;
    icloudDomains: Set<string>;
  },
) {
  const domain = domainOf(address);
  if (
    opts.googleReady &&
    (opts.personalSpace
      ? isGoogleAddress(address, opts.googleDomains)
      : opts.googleDomains.has(domain))
  ) {
    return "google" as const;
  }
  if (
    opts.microsoftReady &&
    (opts.personalSpace
      ? isMicrosoftAddress(address, opts.microsoftDomains)
      : opts.microsoftDomains.has(domain))
  ) {
    return "microsoft" as const;
  }
  if (
    opts.icloudReady &&
    (opts.personalSpace
      ? isIcloudAddress(address, opts.icloudDomains)
      : opts.icloudDomains.has(domain))
  ) {
    return "icloud" as const;
  }
  return null;
}

/**
 * Connected Google, Outlook and iCloud inboxes for this workspace, then matching sign-in addresses
 * as inboxes switched off, then inboxes Wok hosts for you here.
 */
export function inboxRows(input: {
  google: { mailboxId: string; address: string; status: string }[];
  microsoft?: { mailboxId: string; address: string; status: string }[];
  icloud?: { mailboxId: string; address: string; status: string }[];
  signIn: string[];
  googleDomains: Set<string>;
  microsoftDomains?: Set<string>;
  icloudDomains?: Set<string>;
  personalSpace?: boolean;
  googleReady?: boolean;
  microsoftReady?: boolean;
  icloudReady?: boolean;
  hosted: { id: string; address: string; status: string }[];
}) {
  const rows: InboxRow[] = [
    ...input.google.map((g) => ({ ...g, kind: "google" as const })),
    ...(input.microsoft ?? []).map((m) => ({ ...m, kind: "microsoft" as const })),
    ...(input.icloud ?? []).map((i) => ({ ...i, kind: "icloud" as const })),
  ];
  const seen = new Set(rows.map((row) => row.address.toLowerCase()));
  const opts = {
    personalSpace: input.personalSpace ?? true,
    googleReady: input.googleReady ?? true,
    microsoftReady: input.microsoftReady ?? false,
    icloudReady: input.icloudReady ?? true,
    googleDomains: input.googleDomains,
    microsoftDomains: input.microsoftDomains ?? new Set<string>(),
    icloudDomains: input.icloudDomains ?? new Set<string>(),
  };
  for (const address of input.signIn) {
    const key = address.toLowerCase();
    if (seen.has(key)) continue;
    const kind = signInProvider(address, opts);
    if (!kind) continue;
    seen.add(key);
    rows.push({ address, kind });
  }
  for (const box of input.hosted) {
    if (seen.has(box.address.toLowerCase())) continue;
    rows.push({ address: box.address, kind: "hosted", mailboxId: box.id, status: box.status });
  }
  return rows;
}
