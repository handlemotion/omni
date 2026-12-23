import {
  GOOGLE_CONNECT_PATH,
  GOOGLE_DISCONNECT_PATH,
  googleConnectResultSchema,
  googleDisconnectResultSchema,
} from "@omni/contracts";
import { randomToken, sha256, toBase64Url } from "@omni/crypto";
import { advanceOrgSetup, forUser } from "@omni/db";
import { Hono, type Context } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { findMember, type AppEnv } from "../context.ts";
import { apiError, notFound } from "../errors.ts";
import { callMailService, MailServiceError } from "../mail-service.ts";
import { limitPerMember } from "../rate-limiter.ts";

const GOOGLE_AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
const SCOPES = ["https://mail.google.com/", "openid", "email", "profile"];
const CALENDAR_SCOPES = {
  off: [],
  on: ["https://www.googleapis.com/auth/calendar.events.readonly"],
  all: [
    "https://www.googleapis.com/auth/calendar.events.readonly",
    "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  ],
} as const;
const COOKIE = "omni_google_connect";
const COOKIE_PATH = "/api/connect/google";

function redirectUri(c: Context<AppEnv>) {
  return new URL(`${COOKIE_PATH}/callback`, c.var.config.auth.baseURL).toString();
}

const RETURNS = { onboarding: "/onboarding", settings: "/settings/accounts" } as const;
type Return = keyof typeof RETURNS;

const googleFlow = z.object({
  state: z.string(),
  verifier: z.string(),
  memberId: z.string(),
  orgId: z.string().optional(),
  back: z.enum(["onboarding", "settings"]).catch("settings"),
}) satisfies z.ZodType<{ back: Return }>;

function readFlow(raw: string | false | undefined) {
  if (!raw) return null;
  try {
    const parsed = googleFlow.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function backToApp(c: Context<AppEnv>, back: Return, outcome: Record<string, string>) {
  const url = new URL(RETURNS[back], c.var.config.auth.webAppURL);
  for (const [key, value] of Object.entries(outcome)) url.searchParams.set(key, value);
  return c.redirect(url.toString(), 302);
}

async function challengeFor(verifier: string) {
  return toBase64Url(await sha256(verifier));
}

async function resolveCallbackMember(
  c: Context<AppEnv>,
  flow: z.infer<typeof googleFlow> | null,
  state: string | undefined,
) {
  if (!flow?.state || !state || flow.state !== state) return null;
  const member = flow.orgId
    ? await findMember(c.var.db, c.var.user.id, flow.orgId, c.var.user.scopeOrgId)
    : c.var.member;
  return member && flow.memberId === member.id ? member : null;
}

function googleMailboxes(c: Context<AppEnv>) {
  return forUser(c.var.db, c.var.user.id, c.var.user.scopeOrgId).googleAccounts();
}

const DESKTOP_STATE = "d.";
const IN_APP = "in_app";

/**
 * Ahead of the member API. The desktop app opens Google's consent in the person's browser, which
 * has neither the session nor the flow's cookie, so a desktop flow's callback is sent on to the
 * app (`omni://open`), which loads the same callback in its own window, where both are.
 */
export const desktopGoogleReturn = createMiddleware<AppEnv>(async (c, next) => {
  const url = new URL(c.req.url);
  const state = url.searchParams.get("state") ?? "";
  if (!state.startsWith(DESKTOP_STATE) || url.searchParams.has(IN_APP)) return next();
  url.searchParams.set(IN_APP, "1");
  const back = new URL("omni://open");
  back.searchParams.set("path", `${url.pathname}${url.search}`);
  return c.redirect(back.toString(), 302);
});

export const connect = new Hono<AppEnv>()
  .get("/google", async (c) =>
    c.json({
      available: c.var.config.auth.google !== undefined,
      accounts: (await googleMailboxes(c)).map(({ id, address, status }) => ({
        mailboxId: id,
        address,
        status,
      })),
    }),
  )

  .get("/google/start", limitPerMember("provision"), async (c) => {
    const google = c.var.config.auth.google;
    if (!google) return apiError(c, "not_found", "Google is not configured");
    const desktop = c.req.query("desktop") === "1";
    const state = `${desktop ? DESKTOP_STATE : ""}${randomToken(24)}`;
    const verifier = randomToken(48);
    const back: Return = c.req.query("return") === "onboarding" ? "onboarding" : "settings";
    await advanceOrgSetup(c.var.db, c.var.member.orgId, "created");
    await setSignedCookie(
      c,
      COOKIE,
      JSON.stringify({
        state,
        verifier,
        memberId: c.var.member.id,
        orgId: c.var.member.orgId,
        back,
      }),
      c.var.config.auth.secret,
      {
        path: COOKIE_PATH,
        httpOnly: true,
        secure: new URL(c.var.config.auth.baseURL).protocol === "https:",
        sameSite: "Lax",
        maxAge: 600,
      },
    );
    const url = new URL(GOOGLE_AUTHORIZE);
    url.search = new URLSearchParams({
      client_id: google.clientId,
      redirect_uri: redirectUri(c),
      response_type: "code",
      scope: [...SCOPES, ...CALENDAR_SCOPES[c.var.config.GOOGLE_CALENDAR]].join(" "),
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "false",
      state,
      code_challenge: await challengeFor(verifier),
      code_challenge_method: "S256",
    }).toString();
    const hint = c.req.query("hint");
    if (hint && hint.length <= 320) url.searchParams.set("login_hint", hint);
    return desktop ? c.json({ url: url.toString() }) : c.redirect(url.toString(), 302);
  })

  .get("/google/callback", limitPerMember("provision"), async (c) => {
    const raw = await getSignedCookie(c, c.var.config.auth.secret, COOKIE);
    deleteCookie(c, COOKIE, { path: COOKIE_PATH });
    const flow = readFlow(raw);
    const { code, state, error } = c.req.query();
    const back = flow?.back ?? "settings";
    const member = await resolveCallbackMember(c, flow, state);
    if (!member) {
      return backToApp(c, back, { google: "error", reason: "expired" });
    }
    if (error || !code || !flow?.verifier) {
      return backToApp(c, back, {
        google: "error",
        reason: error === "access_denied" ? "denied" : "failed",
      });
    }
    try {
      const connected = await callMailService(
        c.var,
        GOOGLE_CONNECT_PATH,
        {
          orgId: member.orgId,
          memberId: member.id,
          userId: c.var.user.id,
          ...(c.var.user.scopeOrgId ? { scopeOrgId: c.var.user.scopeOrgId } : {}),
          ...(c.var.config.auth.billing ? { planCaps: true } : {}),
          code,
          codeVerifier: flow.verifier,
          redirectUri: redirectUri(c),
        },
        googleConnectResultSchema,
      );
      const landed = connected.orgId ?? member.orgId;
      if (landed === member.orgId) {
        await advanceOrgSetup(c.var.db, member.orgId, "mailboxes_created");
      }
      return backToApp(c, back, {
        google: "connected",
        mailboxId: connected.mailboxId,
        ...(connected.orgId ? { workspaceId: connected.orgId } : {}),
      });
    } catch (failure) {
      if (!(failure instanceof MailServiceError)) throw failure;
      return backToApp(c, back, {
        google: "error",
        reason: failure.status === 409 ? "in_use" : "failed",
      });
    }
  })

  .delete("/google/:mailboxId", limitPerMember("provision"), async (c) => {
    const mailboxId = c.req.param("mailboxId");
    const account = (await googleMailboxes(c)).find((m) => m.id === mailboxId);
    if (!account) notFound();
    await callMailService(
      c.var,
      GOOGLE_DISCONNECT_PATH,
      { orgId: account.orgId, memberId: account.memberId, mailboxId, userId: c.var.user.id },
      googleDisconnectResultSchema,
    );
    return c.body(null, 204);
  });
