import {
  GOOGLE_CONNECT_PATH,
  GOOGLE_DISCONNECT_PATH,
  ICLOUD_CONNECT_PATH,
  ICLOUD_DISCONNECT_PATH,
  MICROSOFT_CONNECT_PATH,
  MICROSOFT_DISCONNECT_PATH,
  googleConnectResultSchema,
  googleDisconnectResultSchema,
  icloudConnectResultSchema,
  icloudDisconnectResultSchema,
  microsoftConnectResultSchema,
  microsoftDisconnectResultSchema,
} from "@omni/contracts";
import { randomToken, sha256, toBase64Url } from "@omni/crypto";
import { advanceOrgSetup, forMember, memberInOrg, transferConnectedMailbox } from "@omni/db";
import { Hono, type Context } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { requireCap } from "../billing.ts";
import { findMember, type AppEnv } from "../context.ts";
import { apiError, notFound } from "../errors.ts";
import { callMailService, MailServiceError } from "../mail-service.ts";
import { limitPerMember } from "../rate-limiter.ts";
import { zValidator } from "../validator.ts";

interface OAuthProviderSpec {
  id: "google" | "microsoft";
  label: string;
  authorizeUrl: string;
  scopes: readonly string[];
  extraAuthorizeParams: Record<string, string>;
  cookie: string;
  cookiePath: string;
  connectPath: string;
  disconnectPath: string;
  connectResultSchema: typeof googleConnectResultSchema;
  disconnectResultSchema: typeof googleDisconnectResultSchema;
  client: (c: Context<AppEnv>) => { clientId: string; clientSecret: string } | undefined;
  accounts: (
    c: Context<AppEnv>,
  ) => Promise<{ id: string; orgId: string; address: string; status: string; memberId: string }[]>;
}

const GOOGLE_SPEC: OAuthProviderSpec = {
  id: "google",
  label: "Google",
  authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
  scopes: ["https://mail.google.com/", "openid", "email", "profile"],
  extraAuthorizeParams: {
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
  },
  cookie: "omni_google_connect",
  cookiePath: "/api/connect/google",
  connectPath: GOOGLE_CONNECT_PATH,
  disconnectPath: GOOGLE_DISCONNECT_PATH,
  connectResultSchema: googleConnectResultSchema,
  disconnectResultSchema: googleDisconnectResultSchema,
  client: (c) => c.var.config.auth.google,
  accounts: (c) => forMember(c.var.db, c.var.member.id).googleAccounts(),
};

const MICROSOFT_SPEC: OAuthProviderSpec = {
  id: "microsoft",
  label: "Microsoft",
  authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
  scopes: [
    "https://outlook.office.com/IMAP.AccessAsUser.All",
    "https://outlook.office.com/SMTP.Send",
    "offline_access",
    "openid",
    "email",
    "profile",
  ],
  extraAuthorizeParams: {
    response_mode: "query",
    prompt: "consent",
  },
  cookie: "omni_microsoft_connect",
  cookiePath: "/api/connect/microsoft",
  connectPath: MICROSOFT_CONNECT_PATH,
  disconnectPath: MICROSOFT_DISCONNECT_PATH,
  connectResultSchema: microsoftConnectResultSchema,
  disconnectResultSchema: microsoftDisconnectResultSchema,
  client: (c) => c.var.config.auth.microsoft,
  accounts: (c) => forMember(c.var.db, c.var.member.id).microsoftAccounts(),
};

function redirectUri(c: Context<AppEnv>, spec: OAuthProviderSpec) {
  return new URL(`${spec.cookiePath}/callback`, c.var.config.auth.baseURL).toString();
}

const RETURNS = { onboarding: "/onboarding", settings: "/settings/inboxes" } as const;
type Return = keyof typeof RETURNS;

const oauthFlow = z.object({
  state: z.string(),
  verifier: z.string(),
  memberId: z.string(),
  orgId: z.string().optional(),
  back: z.enum(["onboarding", "settings"]).catch("settings"),
}) satisfies z.ZodType<{ back: Return }>;

function readFlow(raw: string | false | undefined) {
  if (!raw) return null;
  try {
    const parsed = oauthFlow.safeParse(JSON.parse(raw));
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
  flow: z.infer<typeof oauthFlow> | null,
  state: string | undefined,
) {
  if (!flow?.state || !state || flow.state !== state) return null;
  const member = flow.orgId
    ? await findMember(c.var.db, c.var.user.id, flow.orgId, c.var.user.scopeOrgId)
    : c.var.member;
  return member && flow.memberId === member.id ? member : null;
}

const DESKTOP_STATE = "d.";
const IN_APP = "in_app";

/**
 * Ahead of the member API. The desktop app opens OAuth consent in the person's browser, which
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

async function listAccounts(c: Context<AppEnv>, spec: OAuthProviderSpec) {
  return c.json({
    available: spec.client(c) !== undefined,
    accounts: (await spec.accounts(c)).map(({ id, orgId, address, status }) => ({
      mailboxId: id,
      orgId,
      address,
      status,
    })),
  });
}

async function startConnect(c: Context<AppEnv>, spec: OAuthProviderSpec) {
  const client = spec.client(c);
  if (!client) return apiError(c, "not_found", `${spec.label} is not configured`);
  const desktop = c.req.query("desktop") === "1";
  const state = `${desktop ? DESKTOP_STATE : ""}${randomToken(24)}`;
  const verifier = randomToken(48);
  const back: Return = c.req.query("return") === "onboarding" ? "onboarding" : "settings";
  await advanceOrgSetup(c.var.db, c.var.member.orgId, "created");
  await setSignedCookie(
    c,
    spec.cookie,
    JSON.stringify({
      state,
      verifier,
      memberId: c.var.member.id,
      orgId: c.var.member.orgId,
      back,
    }),
    c.var.config.auth.secret,
    {
      path: spec.cookiePath,
      httpOnly: true,
      secure: new URL(c.var.config.auth.baseURL).protocol === "https:",
      sameSite: "Lax",
      maxAge: 600,
    },
  );
  const url = new URL(spec.authorizeUrl);
  url.search = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: redirectUri(c, spec),
    response_type: "code",
    scope: spec.scopes.join(" "),
    ...spec.extraAuthorizeParams,
    state,
    code_challenge: await challengeFor(verifier),
    code_challenge_method: "S256",
  }).toString();
  const hint = c.req.query("hint");
  if (hint && hint.length <= 320) url.searchParams.set("login_hint", hint);
  return desktop ? c.json({ url: url.toString() }) : c.redirect(url.toString(), 302);
}

async function handleCallback(c: Context<AppEnv>, spec: OAuthProviderSpec) {
  const raw = await getSignedCookie(c, c.var.config.auth.secret, spec.cookie);
  deleteCookie(c, spec.cookie, { path: spec.cookiePath });
  const flow = readFlow(raw);
  const { code, state, error } = c.req.query();
  const back = flow?.back ?? "settings";
  const member = await resolveCallbackMember(c, flow, state);
  if (!member) {
    return backToApp(c, back, { [spec.id]: "error", reason: "expired" });
  }
  if (error || !code || !flow?.verifier) {
    return backToApp(c, back, {
      [spec.id]: "error",
      reason: error === "access_denied" ? "denied" : "failed",
    });
  }
  try {
    const connected = await callMailService(
      c.var,
      spec.connectPath,
      {
        orgId: member.orgId,
        memberId: member.id,
        userId: c.var.user.id,
        ...(c.var.user.scopeOrgId ? { scopeOrgId: c.var.user.scopeOrgId } : {}),
        ...(c.var.config.auth.billing ? { planCaps: true } : {}),
        code,
        codeVerifier: flow.verifier,
        redirectUri: redirectUri(c, spec),
      },
      spec.connectResultSchema,
    );
    const landed = connected.orgId ?? member.orgId;
    if (landed === member.orgId) {
      await advanceOrgSetup(c.var.db, member.orgId, "mailboxes_created");
    }
    return backToApp(c, back, {
      [spec.id]: "connected",
      mailboxId: connected.mailboxId,
      ...(connected.orgId ? { workspaceId: connected.orgId } : {}),
    });
  } catch (failure) {
    if (!(failure instanceof MailServiceError)) throw failure;
    return backToApp(c, back, {
      [spec.id]: "error",
      reason: failure.status === 409 ? "in_use" : "failed",
    });
  }
}

async function disconnectAccount(c: Context<AppEnv>, spec: OAuthProviderSpec) {
  const mailboxId = c.req.param("mailboxId");
  const account = (await spec.accounts(c)).find((m) => m.id === mailboxId);
  if (!account) notFound();
  await callMailService(
    c.var,
    spec.disconnectPath,
    { orgId: account.orgId, memberId: account.memberId, mailboxId, userId: c.var.user.id },
    spec.disconnectResultSchema,
  );
  return c.body(null, 204);
}

const icloudConnectRequestSchema = z.object({
  email: z.string().trim().email().max(320),
  appPassword: z.string().trim().min(1).max(200),
  loginEmail: z.string().trim().email().max(320).optional(),
});

async function listIcloudAccounts(c: Context<AppEnv>) {
  const accounts = await forMember(c.var.db, c.var.member.id).icloudAccounts();
  return c.json({
    available: true,
    accounts: accounts.map(({ id, orgId, address, status }) => ({
      mailboxId: id,
      orgId,
      address,
      status,
    })),
  });
}

async function disconnectIcloudAccount(c: Context<AppEnv>) {
  const mailboxId = c.req.param("mailboxId");
  const account = (await forMember(c.var.db, c.var.member.id).icloudAccounts()).find(
    (m) => m.id === mailboxId,
  );
  if (!account) notFound();
  await callMailService(
    c.var,
    ICLOUD_DISCONNECT_PATH,
    { orgId: account.orgId, memberId: account.memberId, mailboxId, userId: c.var.user.id },
    icloudDisconnectResultSchema,
  );
  return c.body(null, 204);
}

export const connect = new Hono<AppEnv>()
  .get("/google", (c) => listAccounts(c, GOOGLE_SPEC))
  .get("/google/start", limitPerMember("provision"), (c) => startConnect(c, GOOGLE_SPEC))
  .get("/google/callback", limitPerMember("provision"), (c) => handleCallback(c, GOOGLE_SPEC))
  .delete("/google/:mailboxId", limitPerMember("provision"), (c) =>
    disconnectAccount(c, GOOGLE_SPEC),
  )
  .get("/microsoft", (c) => listAccounts(c, MICROSOFT_SPEC))
  .get("/microsoft/start", limitPerMember("provision"), (c) => startConnect(c, MICROSOFT_SPEC))
  .get("/microsoft/callback", limitPerMember("provision"), (c) => handleCallback(c, MICROSOFT_SPEC))
  .delete("/microsoft/:mailboxId", limitPerMember("provision"), (c) =>
    disconnectAccount(c, MICROSOFT_SPEC),
  )
  .get("/icloud", (c) => listIcloudAccounts(c))
  .post(
    "/icloud",
    limitPerMember("provision"),
    zValidator("json", icloudConnectRequestSchema),
    async (c) => {
      const { email, appPassword, loginEmail } = c.req.valid("json");
      const member = c.var.member;
      await advanceOrgSetup(c.var.db, member.orgId, "created");
      const connected = await callMailService(
        c.var,
        ICLOUD_CONNECT_PATH,
        {
          orgId: member.orgId,
          memberId: member.id,
          userId: c.var.user.id,
          ...(c.var.user.scopeOrgId ? { scopeOrgId: c.var.user.scopeOrgId } : {}),
          ...(c.var.config.auth.billing ? { planCaps: true } : {}),
          email,
          appPassword,
          ...(loginEmail ? { loginEmail } : {}),
        },
        icloudConnectResultSchema,
      );
      const landed = connected.orgId ?? member.orgId;
      if (landed === member.orgId) {
        await advanceOrgSetup(c.var.db, member.orgId, "mailboxes_created");
      }
      return c.json(connected, connected.created ? 201 : 200);
    },
  )
  .delete("/icloud/:mailboxId", limitPerMember("provision"), (c) => disconnectIcloudAccount(c))
  .post(
    "/:mailboxId/transfer",
    limitPerMember("provision"),
    zValidator("json", z.object({ organizationId: z.string().min(1) })),
    async (c) => {
      const { db, member, user } = c.var;
      const to = c.req.valid("json").organizationId;
      if (to === member.orgId) throw new HTTPException(400, { message: "that is this workspace" });
      if (user.scopeOrgId) {
        throw new HTTPException(403, {
          message: "signed in with a work address: sign in another way to move an inbox",
        });
      }
      const target = await memberInOrg(db, user.id, to);
      if (!target) {
        throw new HTTPException(403, {
          message: "you can only move an inbox to a workspace you belong to",
        });
      }
      await requireCap(db, c.var.config, to, "mailboxes");
      const mailboxId = c.req.param("mailboxId");
      const result = await transferConnectedMailbox(db, {
        mailboxId,
        fromOrgId: member.orgId,
        fromMemberId: member.id,
        toOrgId: to,
        toMemberId: target.id,
      });
      if (!result.ok) {
        if (result.reason === "mailbox_conflict") {
          throw new HTTPException(409, {
            message: `the destination workspace already has ${result.addresses.join(", ")}`,
          });
        }
        if (result.reason === "not_movable") {
          throw new HTTPException(400, {
            message:
              "only connected Google, Outlook, and iCloud accounts can be moved individually",
          });
        }
        if (result.reason === "domain_locked") {
          throw new HTTPException(409, {
            message: "this address belongs to a workspace domain: move the domain instead",
          });
        }
        notFound();
      }
      await advanceOrgSetup(db, to, "mailboxes_created");
      return c.json({ transferred: true, mailboxId: result.mailboxId, organizationId: to });
    },
  );
