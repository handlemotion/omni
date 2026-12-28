import {
  domainLogoSource,
  logoEdge,
  logoSource,
  type LogoEdge,
  type LogoSource,
} from "@omni/mail-core/sender-logo";
import { queryOptions } from "@tanstack/react-query";
import { api } from "./api.ts";
import { keys } from "./query-keys.ts";

export type SenderLogoFor = { address: string } | { domain: string };

export interface SenderLogo {
  src: string;
  /** `photo` (a Gravatar) fills the avatar; a logo's edge decides its tile. */
  edge: LogoEdge | { kind: "photo" };
}

const SAMPLE = 32;

const resolved = new Map<string, SenderLogo | null>();
const inflight = new Map<string, Promise<SenderLogo | null>>();
const listeners = new Map<string, Set<() => void>>();

export function senderLogoKey(who: SenderLogoFor | null) {
  const source = who && ("address" in who ? logoSource(who.address) : domainLogoSource(who.domain));
  const key = source?.kind === "domain" ? `@${source.domain}` : (source?.address ?? "");
  return { key, source: source ?? null };
}

export function getCachedSenderLogo(key: string) {
  return resolved.get(key);
}

export function subscribeSenderLogo(key: string, source: LogoSource, listener: () => void) {
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(listener);
  if (!resolved.has(key) && !inflight.has(key)) {
    const promise = loadSenderLogo(source).then(
      (result) => {
        resolved.set(key, result);
        inflight.delete(key);
        const current = listeners.get(key);
        if (current) for (const fn of current) fn();
        return result;
      },
      () => {
        resolved.set(key, null);
        inflight.delete(key);
        const current = listeners.get(key);
        if (current) for (const fn of current) fn();
        return null;
      },
    );
    inflight.set(key, promise);
  }
  return () => {
    set?.delete(listener);
    if (set?.size === 0) listeners.delete(key);
  };
}

export function senderLogoQuery(who: SenderLogoFor | null) {
  const { key, source } = senderLogoKey(who);
  return queryOptions({
    queryKey: keys.senderLogo(key),
    queryFn: () => (source ? loadSenderLogo(source) : null),
    enabled: !!source,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
}

const loadSenderLogo: (source: LogoSource) => Promise<SenderLogo | null> = async (source) => {
  const query = source.kind === "domain" ? { domain: source.domain } : { address: source.address };
  const src = api["sender-logo"].$url({ query }).toString();
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
  } catch {
    return null;
  }
  if (source.kind === "gravatar") return { src, edge: { kind: "photo" } };
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SAMPLE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return { src, edge: { kind: "busy" } };
  context.drawImage(image, 0, 0, SAMPLE, SAMPLE);
  return { src, edge: logoEdge(context.getImageData(0, 0, SAMPLE, SAMPLE).data, SAMPLE, SAMPLE) };
};
