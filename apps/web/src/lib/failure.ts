import { ApiError } from "@omni/client";
import * as Sentry from "@sentry/browser";
import { onlineManager } from "@tanstack/react-query";
import { askApi } from "./connectivity.ts";

type FailureKind =
  | "stale_build"
  | "offline"
  | "unauthenticated"
  | "permission"
  | "not_found"
  | "refused"
  | "rate_limit"
  | "unavailable"
  | "server"
  | "bug";

/** A classified failure, tagged like Effect's `Data.TaggedError` so a `switch` on `kind` is exhaustive. */
export interface Failure {
  readonly kind: FailureKind;
  /** The same action may succeed later, unchanged. */
  readonly retryable: boolean;
  /** The Worker's stable code, when the failure came from the API. */
  readonly code?: string;
  /** Shown on the error page and attached to reports, so a person can quote it. */
  readonly requestId?: string;
  readonly cause: unknown;
}

const STALE_BUILD = [
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /Failed to load module script/i,
  /is not a valid JavaScript MIME type/i,
  /Unable to preload CSS/i,
  /Loading (CSS )?chunk [\w-]+ failed/i,
];

function isStaleBuild(error: unknown) {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return STALE_BUILD.some((pattern) => pattern.test(message));
}

const BY_CATEGORY: Record<string, FailureKind> = {
  validation: "refused",
  unauthenticated: "unauthenticated",
  permission: "permission",
  not_found: "not_found",
  conflict: "refused",
  payload_too_large: "refused",
  rate_limit: "rate_limit",
  quota: "refused",
  billing: "refused",
  unavailable: "unavailable",
  internal: "server",
};

const byStatus: (status: number) => FailureKind = (status) => {
  if (status === 0) return "offline";
  if (status === 401) return "unauthenticated";
  if (status === 403) return "permission";
  if (status === 404 || status === 410) return "not_found";
  if (status === 429) return "rate_limit";
  if (status === 502 || status === 503 || status === 504) return "unavailable";
  if (status >= 500) return "server";
  return "refused";
};

const fromApi: (error: ApiError) => Failure = (error) => {
  const kind = (error.category && BY_CATEGORY[error.category]) || byStatus(error.status);
  const retryable =
    error.retryable ?? (kind === "offline" || kind === "rate_limit" || kind === "unavailable");
  return { kind, retryable, code: error.code, requestId: error.requestId, cause: error };
};

/** The one place a thrown value becomes a `Failure`. */
export const classify: (error: unknown) => Failure = (error) => {
  if (error instanceof ApiError) return fromApi(error);
  if (isStaleBuild(error)) return { kind: "stale_build", retryable: true, cause: error };
  if (error instanceof TypeError && /fetch|network/i.test(error.message)) {
    return { kind: "offline", retryable: true, cause: error };
  }
  return { kind: "bug", retryable: false, cause: error };
};

function sentence(cause: unknown) {
  const message = cause instanceof Error ? cause.message.trim() : "";
  return message ? message.charAt(0).toUpperCase() + message.slice(1) : null;
}

/**
 * The toast for a failed action that nobody handled itself (`lib/query-client.ts`), by kind:
 * short and plain. A refusal says the Worker's own sentence. Null where something else already
 * speaks (the sign-in redirect, the reload).
 */
export function failureMessage(failure: Failure) {
  switch (failure.kind) {
    case "offline":
      return "You're offline.";
    case "unauthenticated":
    case "stale_build":
      return null;
    case "permission":
      return "You don't have access to that.";
    case "not_found":
      return "That's no longer here.";
    case "refused":
      return sentence(failure.cause) ?? "That didn't go through.";
    case "rate_limit":
      return "Too many at once. Try again in a minute.";
    case "unavailable":
      return "That's unavailable right now. Try again soon.";
    case "server":
      return "Something went wrong. Try again.";
    case "bug":
      return "Something went wrong.";
  }
}

function nextStep(failure: Failure) {
  switch (failure.kind) {
    case "offline":
      return "You're offline. Try again once you're back online.";
    case "unauthenticated":
    case "stale_build":
      return null;
    case "permission":
      return "You no longer have access to this inbox.";
    case "not_found":
      return "That email is no longer here.";
    case "refused":
      return sentence(failure.cause) ?? "Try again.";
    case "rate_limit":
      return "Too many changes at once. Try again in a minute.";
    case "unavailable":
      return "Wok can't reach your mail right now. Try again soon.";
    case "server":
      return "Try again. If it keeps failing, reload Wok.";
    case "bug":
      return "Reload Wok and try again.";
  }
}

/**
 * The toast for a mail action that failed: what did not happen (`what`, as the action's
 * `meta.failed` says it), then what to do about it.
 */
export function actionFailureMessage(failure: Failure, what: string) {
  const next = nextStep(failure);
  return next === null ? null : `${what}. ${next}`;
}

const RELOADS = "omni:reloads-for-update";
const RELOAD_WINDOW_MS = 60_000;
const RELOAD_WAITS_MS = [0, 2_000, 4_000, 8_000, 15_000, 15_000, 15_000, 30_000, 30_000];

let reloading = false;

function recentReloads() {
  const [at, count] = (sessionStorage.getItem(RELOADS) ?? "").split(" ").map(Number);
  return at && count && Date.now() - at < RELOAD_WINDOW_MS ? count : 0;
}

function nextReloadWait() {
  if (reloading) return 0;
  if (!onlineManager.isOnline()) return null;
  try {
    return RELOAD_WAITS_MS[recentReloads()] ?? null;
  } catch {
    return null;
  }
}

function reload() {
  if (reloading) return;
  sessionStorage.setItem(RELOADS, `${Date.now()} ${recentReloads() + 1}`);
  reloading = true;
  window.location.reload();
}

/**
 * Reloads once to pick up the deployed build. False when it reloaded within the last minute, so
 * a page that still works is not reloaded again and again, and when offline, where a reload would
 * land on the browser's own error page.
 */
export function reloadForUpdate() {
  if (nextReloadWait() !== 0) return false;
  reload();
  return true;
}

/** Whether `waitForUpdate` would still reload for this failure. */
export function canWaitForUpdate(failure: Failure) {
  return failure.kind === "stale_build" && nextReloadWait() !== null;
}

/**
 * For a screen whose file is missing. For about a minute after a deploy, some requests still
 * reach the previous build, which lacks the new files. Reloads after a wait that grows each time,
 * about two minutes in all; `giveUp` runs when the API stops answering. Returns the cancel.
 */
export function waitForUpdate(giveUp: () => void) {
  const timer = setTimeout(() => {
    void askApi().then((answers) => (answers ? reload() : giveUp()));
  }, nextReloadWait() ?? 0);
  return () => clearTimeout(timer);
}

/**
 * Sends what nobody expected to Sentry (when the build has a DSN): bugs and server errors. Safe
 * to call for one failure from two layers (a query and the route that loaded it): Sentry marks
 * the error object and sends it once.
 */
export function reportFailure(failure: Failure) {
  if (reloading || (failure.kind !== "bug" && failure.kind !== "server")) return;
  Sentry.captureException(failure.cause, {
    tags: {
      failure_kind: failure.kind,
      ...(failure.requestId && { request_id: failure.requestId }),
    },
  });
}
