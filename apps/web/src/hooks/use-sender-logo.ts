import { useQuery } from "@tanstack/react-query";
import { senderLogoQuery, type SenderLogo, type SenderLogoFor } from "../lib/sender-logo.ts";

export const useSenderLogo: (who: SenderLogoFor | null) => SenderLogo | null = (who) => {
  const { data } = useQuery(senderLogoQuery(who));
  return data ?? null;
};
