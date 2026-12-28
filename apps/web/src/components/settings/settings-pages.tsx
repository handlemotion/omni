import {
  IconCreditCard,
  IconInbox,
  IconSettings,
  IconUserRound,
  IconUsersRound,
} from "@/components/icons/central";
import { type ComponentType, type ReactNode, useMemo } from "react";
import type { SettingsPageId } from "@/hooks/use-settings.ts";
import { useBilling } from "@/hooks/use-billing.ts";

export interface PageDefinition {
  id: SettingsPageId;
  title: string;
  icon: ReactNode;
  /** What the command menu finds it by, besides its title: its sections and the words on its rows. */
  terms: string[];
}

const glyph = (Icon: ComponentType<{ className?: string }>) => <Icon className="size-icon" />;

/** The single personal settings page: profile, theme, sign-in emails, notifications, security, forwarding. */
export const ACCOUNT_PAGE: PageDefinition = {
  id: "account",
  title: "Account",
  icon: glyph(IconUserRound),
  terms: [
    "profile",
    "name",
    "picture",
    "appearance",
    "theme",
    "light",
    "dark",
    "system",
    "email",
    "sign-in emails",
    "sign in",
    "switch account",
    "log out",
    "sign out",
    "notifications",
    "desktop",
    "alerts",
    "new mail",
    "security",
    "passkeys",
    "fingerprint",
    "face",
    "devices",
    "sessions",
    "forwarding",
    "crm",
    "attio",
    "hubspot",
    "bcc",
    "forwarding address",
    "copy",
  ],
};

export const useAccountPages: () => PageDefinition[] = () => [ACCOUNT_PAGE];

/** The active workspace's pages. */
export const WORKSPACE_PAGES: PageDefinition[] = [
  {
    id: "general",
    title: "General",
    icon: glyph(IconSettings),
    terms: ["workspace", "name", "rename", "handle", "logo", "domain", "dns"],
  },
  {
    id: "people",
    title: "People",
    icon: glyph(IconUsersRound),
    terms: [
      "members",
      "invite",
      "invitations",
      "resend",
      "roles",
      "admin",
      "remove",
      "personal inbox",
      "create inbox",
    ],
  },
  {
    id: "inboxes",
    title: "Inboxes",
    icon: glyph(IconInbox),
    terms: [
      "mailboxes",
      "accounts",
      "google",
      "gmail",
      "connect",
      "disconnect",
      "delete",
      "remove",
      "create inbox",
      "personal",
      "shared",
      "shared mailboxes",
      "access",
      "who can see",
      "team",
      "sync",
      "sender name",
      "label",
    ],
  },
  {
    id: "billing",
    title: "Billing",
    icon: glyph(IconCreditCard),
    terms: ["plan", "subscription", "trial", "stripe", "invoices", "payment", "card", "usage"],
  },
];

/** The workspace's pages; Billing only where the install bills (it is optional). */
export function useWorkspacePages() {
  const billed = useBilling().data?.enabled !== false;
  return useMemo(() => WORKSPACE_PAGES.filter((p) => billed || p.id !== "billing"), [billed]);
}
