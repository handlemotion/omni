import { useCallback, useSyncExternalStore } from "react";
import {
  getCachedSenderLogo,
  senderLogoKey,
  subscribeSenderLogo,
  type SenderLogo,
  type SenderLogoFor,
} from "../lib/sender-logo.ts";

const noop = () => () => {};

export const useSenderLogo: (who: SenderLogoFor | null) => SenderLogo | null = (who) => {
  const { key, source } = senderLogoKey(who);
  const cached = key ? getCachedSenderLogo(key) : null;
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!source || !key || getCachedSenderLogo(key) !== undefined) return noop();
      return subscribeSenderLogo(key, source, onChange);
    },
    [key, source],
  );
  const getSnapshot = useCallback(() => (key ? (getCachedSenderLogo(key) ?? null) : null), [key]);
  const value = useSyncExternalStore(subscribe, getSnapshot, () => null);
  return cached !== undefined ? cached : value;
};
