import { router, useLocalSearchParams } from "expo-router";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { createContext, use } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isMailPage, type MailPage } from "@/lib/mail.ts";
import { headerBar } from "@/theme/tokens.ts";

/** Where a root page starts: under the line of views. */
export const useShellTop = () => useSafeAreaInsets().top + headerBar;

/** How far a root page's content starts below the top of the screen: under the transparent top bar. */
export const TopInset = createContext<number | undefined>(undefined);
export function useTopInset() {
  const provided = use(TopInset);
  const header = use(HeaderHeightContext);
  return provided ?? header ?? 0;
}

/** A page the root shows: a list of threads, or the drafts. */
export type RootPageId = MailPage | "drafts";

const isRootPage = (page: string | undefined): page is RootPageId =>
  page === "drafts" || isMailPage(page);

type PlaceParams = { page?: string; label?: string; mailbox?: string };

/** Which mail the root page shows, and how its bars change it in place. */
export function useMenuPlace() {
  const { page, label, mailbox } = useLocalSearchParams<PlaceParams>();
  const mailPage: RootPageId = isRootPage(page) ? page : "inbox";
  const openMail = (next: { page?: RootPageId; label?: string; mailbox?: string | null }) =>
    router.setParams({
      page: next.page ?? mailPage,
      label: next.page ? next.label : label,
      mailbox: next.mailbox === undefined ? mailbox : (next.mailbox ?? undefined),
    });
  return { mailPage, label, mailbox, openMail };
}
