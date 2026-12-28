import { domainOf, isWebmailDomain } from "@omni/mail-core/addresses";
import { useQuery } from "@tanstack/react-query";
import { api, buildSessionHeaders, peekSessionCookie, sessionHeaders } from "./api.ts";
import { keys } from "./query-keys.ts";
import { cacheEpoch } from "./workspace-id.ts";

/** Whose logo: a sender's address (their company's mark, or a webmail sender's Gravatar), or a company's domain. */
export type LogoFor = { address: string } | { domain: string };

export interface LogoSource {
  uri: string;
  headers: Record<string, string>;
  /** Both fill the avatar; a company's mark (not a photo) adds a hairline edge and a white tile. */
  photo: boolean;
}

let cachedEpoch = -1;
let cachedHeadersRef: Record<string, string> | undefined;
const logoCache = new Map<string, LogoSource>();

function getLogoSource(key: string, headers: Record<string, string>) {
  const epoch = cacheEpoch();
  if (epoch !== cachedEpoch || headers !== cachedHeadersRef) {
    cachedEpoch = epoch;
    cachedHeadersRef = headers;
    logoCache.clear();
  }
  let found = logoCache.get(key);
  if (!found) {
    const byDomain = key.startsWith("@");
    const query = byDomain ? { domain: key.slice(1) } : { address: key };
    const domain = byDomain ? null : domainOf(key);
    found = {
      uri: api["sender-logo"].$url({ query }).toString(),
      headers,
      photo: !!domain && isWebmailDomain(domain),
    };
    logoCache.set(key, found);
  }
  return found;
}

/**
 * Where `who`'s logo is, with the session to fetch it, for `expo-image` (which caches it in RAM
 * and on disk). Shares one cached header query across all rows instead of creating a query and
 * reading Keychain per unique sender.
 */
export function useLogoSource(who: LogoFor | null) {
  const key = !who
    ? ""
    : "address" in who
      ? who.address.trim().toLowerCase()
      : `@${who.domain.trim().toLowerCase()}`;
  const enabled = !!who && key.length > 1;
  const { data: fetchedHeaders } = useQuery({
    queryKey: keys.storageHeaders(),
    queryFn: () => sessionHeaders(),
    staleTime: 60_000,
    enabled,
  });
  if (!enabled) return null;
  const warmCookie = peekSessionCookie();
  const headers =
    fetchedHeaders ?? (warmCookie !== undefined ? buildSessionHeaders(warmCookie) : null);
  if (!headers) return null;
  return getLogoSource(key, headers);
}
