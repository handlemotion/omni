import {
  IconBell,
  IconBox2AltFill,
  IconCreditCard,
  IconForward,
  IconMail,
  IconMailbox,
  IconSettingsGear1,
  IconShield,
  IconUserRound,
  IconUsersRound,
} from "@/components/icons/central";
import { type ComponentType, useMemo } from "react";
import type { SettingsPageId } from "@/hooks/use-settings.ts";
import { useBilling } from "@/hooks/use-billing.ts";

export interface PageDefinition {
  id: SettingsPageId;
  title: string;
  icon: ComponentType<{ className?: string }>;
  /** What the command menu finds it by, besides its title: its sections and the words on its rows. */
  terms: string[];
}

/** Personal settings pages, shared across workspaces. */
export const ACCOUNT_PAGES: PageDefinition[] = [
  {
    id: "profile",
    title: "Profile",
    icon: IconUserRound,
    terms: ["profile", "name", "picture", "appearance", "theme", "light", "dark", "system"],
  },
  {
    id: "accounts",
    title: "Accounts",
    icon: IconMail,
    terms: ["email", "sign-in emails", "sign in", "switch account", "log out", "sign out"],
  },
  {
    id: "security",
    title: "Security",
    icon: IconShield,
    terms: ["security", "passkeys", "fingerprint", "face", "devices", "sessions", "sign out"],
  },
  {
    id: "notifications",
    title: "Notifications",
    icon: IconBell,
    terms: ["notifications", "desktop", "alerts", "new mail"],
  },
  {
    id: "forwarding",
    title: "Forwarding",
    icon: IconForward,
    terms: ["forwarding", "crm", "attio", "hubspot", "bcc", "forwarding address", "copy"],
  },
];

export const useAccountPages: () => PageDefinition[] = () => ACCOUNT_PAGES;

/** The active workspace's pages. */
export const WORKSPACE_PAGES: PageDefinition[] = [
  {
    id: "general",
    title: "General",
    icon: IconSettingsGear1,
    terms: ["workspace", "name", "rename", "handle", "logo", "domain", "dns"],
  },
  {
    id: "people",
    title: "People",
    icon: IconUsersRound,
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
    icon: IconBox2AltFill,
    terms: [
      "mailboxes",
      "accounts",
      "google",
      "gmail",
      "outlook",
      "microsoft",
      "icloud",
      "apple",
      "connect",
      "disconnect",
      "delete",
      "remove",
      "create inbox",
      "personal",
      "sync",
      "sender name",
      "label",
    ],
  },
  {
    id: "shared",
    title: "Shared",
    icon: IconMailbox,
    terms: ["shared mailboxes", "access", "who can see", "team", "add mailbox", "hello"],
  },
  {
    id: "billing",
    title: "Billing",
    icon: IconCreditCard,
    terms: ["plan", "subscription", "trial", "stripe", "invoices", "payment", "card", "usage"],
  },
];

/** The workspace's pages; Billing only where the install bills (it is optional). */
export function useWorkspacePages() {
  const billed = useBilling().data?.enabled !== false;
  return useMemo(() => WORKSPACE_PAGES.filter((p) => billed || p.id !== "billing"), [billed]);
}
