import { expoClient } from "@better-auth/expo/client";
import { WORKSPACE_HEADER, createApi, createAuth, createCall, type Api } from "@omni/client";
import { onlineManager } from "@tanstack/react-query";
import * as SecureStore from "./secure-store";
import { AppState, Platform } from "react-native";
import { config } from "./config.ts";
import { currentWorkspaceId } from "./workspace-id.ts";

const REQUEST_TIMEOUT_MS = 20_000;

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit) {
  const caller = init.signal;
  if (caller?.aborted) return fetch(input, init);
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  caller?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    onlineManager.setOnline(true);
    return response;
  } catch (error) {
    if (timedOut && !caller?.aborted) throw new Error("Request timed out", { cause: error });
    throw error;
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener("abort", onAbort);
  }
}

/** Where the auth client keeps the session: `<prefix>_cookie` in SecureStore. */
export const STORAGE_PREFIX = "omni";

export const auth = createAuth({
  baseUrl: config.apiUrl,
  plugins: [
    expoClient({ scheme: config.scheme, storagePrefix: STORAGE_PREFIX, storage: SecureStore }),
  ],
});

let cachedCookie: string | null | undefined;
let cookieRead: Promise<string | null> | undefined;
let cookieVersion = 0;

if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") invalidateSessionCookie();
  });
}

/** Drops the in-memory session cookie so the next read pulls the latest value from Keychain. */
export function invalidateSessionCookie() {
  cookieVersion += 1;
  cachedCookie = undefined;
  cookieRead = undefined;
}

/** The cached session cookie if already loaded, else undefined (never touches Keychain). */
export function peekSessionCookie() {
  if (Platform.OS === "web") return null;
  return cachedCookie;
}

/**
 * The session cookie, cached in memory while the app stays in the foreground so requests,
 * avatar logos, and message views avoid repeating async Keychain reads.
 */
export function getSessionCookie() {
  if (Platform.OS === "web") return Promise.resolve<string | null>(null);
  if (cachedCookie !== undefined) return Promise.resolve(cachedCookie);
  if (cookieRead) return cookieRead;
  const version = cookieVersion;
  const pending = Promise.resolve(auth.getCookie()).then(
    (value) => {
      const normalized = value || null;
      if (cookieVersion === version) {
        cachedCookie = normalized;
        cookieRead = undefined;
      }
      return normalized;
    },
    (error) => {
      if (cookieVersion === version) cookieRead = undefined;
      throw error;
    },
  );
  cookieRead = pending;
  return pending;
}

/** Starts reading the session cookie early during launch so the first requests skip waiting. */
export function warmSessionCookie() {
  if (Platform.OS === "web") return;
  void getSessionCookie().catch(() => {});
}

/**
 * Typed Hono RPC calls with the session attached, naming the app's workspace. Prefer `call()` to
 * unwrap them.
 */
export const api: Api = createApi({
  baseUrl: config.apiUrl,
  headers: () => {
    const headers: Record<string, string> = {};
    const workspace = currentWorkspaceId();
    if (workspace) headers[WORKSPACE_HEADER] = workspace;
    return headers;
  },
  fetch: async (input, init) => {
    if (Platform.OS === "web") return fetchWithTimeout(input, { ...init, credentials: "include" });
    const headers = new Headers(init?.headers);
    const cookie = await getSessionCookie();
    if (cookie) headers.set("cookie", cookie);
    const response = await fetchWithTimeout(input, { ...init, headers, credentials: "omit" });
    if (response.headers.get("set-cookie")) invalidateSessionCookie();
    return response;
  },
});

/**
 * Request options that name `workspace` on a call, whatever the app is in when it runs: a mutation
 * captures the workspace when the person acts, so a retry after they switch still lands there.
 */
export function inWorkspace(workspace: string | null) {
  return workspace ? { headers: { [WORKSPACE_HEADER]: workspace } } : {};
}

/** Awaits a Hono RPC call and returns its typed body, or throws `ApiError`. */
export const call = createCall({
  onAnswer: () => onlineManager.setOnline(true),
});

export { ApiError } from "@omni/client";

/** Build session + workspace headers synchronously from a known cookie (used by fast image paths). */
export function buildSessionHeaders(
  cookie: string | null,
  workspace: string | null = currentWorkspaceId(),
) {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  if (workspace) headers[WORKSPACE_HEADER] = workspace;
  return headers;
}

/**
 * The session and the workspace, for a request the app makes outside `call()`: a download, an
 * upload, an image the system loads.
 */
export async function sessionHeaders(workspace = currentWorkspaceId()) {
  const cookie = await getSessionCookie();
  return buildSessionHeaders(cookie, workspace);
}
