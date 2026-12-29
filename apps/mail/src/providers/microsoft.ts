import { randomUUIDv7 } from "node:crypto";
import type { MicrosoftConnectBody, MicrosoftConnectResult } from "@omni/contracts";
import { PLAN_LIMITS } from "@omni/contracts";
import type { Keyring } from "@omni/crypto";
import {
  capUsage,
  type Db,
  findMicrosoftMailboxes,
  findOrgMailbox,
  mailboxOwnerIds,
  placeForAddress,
  saveMailbox,
  workspacePlan,
} from "@omni/db";
import { z } from "zod";
import { type MicrosoftCredentials, sealCredentials } from "../credentials.ts";
import type { Logger } from "../log.ts";
import type { ServerEndpoint, TokenSource } from "../mailbox-config.ts";
import { ProvisionError } from "../provisioning.ts";

export const MICROSOFT_SERVERS: { imap: ServerEndpoint; smtp: ServerEndpoint } = {
  imap: { host: "outlook.office365.com", port: 993, secure: true },
  smtp: { host: "smtp.office365.com", port: 587, secure: false },
};

const TOKEN_URL = "https://login.microsoftonline.com/common/oauth2/v2.0/token";
const IMAP_SCOPE = "https://outlook.office.com/IMAP.AccessAsUser.All";
const SMTP_SCOPE = "https://outlook.office.com/SMTP.Send";

/**
 * Scopes to ask Microsoft for. `IMAP.AccessAsUser.All` and `SMTP.Send` on `outlook.office.com`
 * unlock XOAUTH2 on `outlook.office365.com` and `smtp.office365.com` for both personal
 * Outlook.com accounts and Microsoft 365 work/school accounts. `offline_access` returns a
 * refresh token; `openid`, `email` and `profile` bring the account's address and name in the id token.
 */
export const MICROSOFT_MAIL_SCOPES = [
  IMAP_SCOPE,
  SMTP_SCOPE,
  "offline_access",
  "openid",
  "email",
  "profile",
] as const;

const REFRESH_MARGIN_MS = 5 * 60_000;

/** Microsoft refused the refresh token: access was revoked or needs re-consent. Only reconnecting fixes it. */
export class MicrosoftGrantRevoked extends Error {
  override name = "MicrosoftGrantRevoked";
}

/** Microsoft answered with an error we cannot act on (bad client config, outage). */
export class MicrosoftOAuthError extends Error {
  override name = "MicrosoftOAuthError";
  readonly code: string;
  constructor(code: string, description: string) {
    super(`Microsoft OAuth: ${code}${description ? ` (${description})` : ""}`);
    this.code = code;
  }
}

export interface MicrosoftAccessToken {
  value: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  /** Present when Microsoft rotated the refresh token. */
  refreshToken?: string;
}

export interface MicrosoftGrant extends MicrosoftAccessToken {
  refreshToken: string;
  /** The address Microsoft verified for this account. */
  email: string;
  /** The account's display name, when Microsoft sent one. */
  name?: string;
}

export interface MicrosoftOAuth {
  exchangeCode(input: {
    code: string;
    redirectUri: string;
    codeVerifier?: string;
  }): Promise<MicrosoftGrant>;
  refresh(refreshToken: string): Promise<MicrosoftAccessToken>;
}

const tokenResponse = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().int().positive(),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
  id_token: z.string().optional(),
});

const errorResponse = z.object({
  error: z.string(),
  error_description: z.string().optional(),
});

const idTokenClaims = z.object({
  iss: z.string().startsWith("https://login.microsoftonline.com/"),
  aud: z.string(),
  email: z.string().min(3).optional(),
  preferred_username: z.string().min(3).optional(),
  name: z.string().trim().min(1).max(80).optional().catch(undefined),
});

function hasScope(granted: Set<string>, expected: string) {
  const lower = expected.toLowerCase();
  const short = lower.slice(lower.lastIndexOf("/") + 1);
  return granted.has(lower) || granted.has(short);
}

export function createMicrosoftOAuth(
  client: { clientId: string; clientSecret: string },
  fetchImpl: typeof fetch = fetch,
) {
  async function token(params: Record<string, string>) {
    const response = await fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: client.clientId,
        client_secret: client.clientSecret,
        ...params,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const json: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = errorResponse.safeParse(json);
      const code = error.success ? error.data.error : `http_${response.status}`;
      if (code === "invalid_grant" || code === "interaction_required") {
        throw new MicrosoftGrantRevoked("Microsoft refused the grant");
      }
      throw new MicrosoftOAuthError(
        code,
        error.success ? (error.data.error_description ?? "") : "",
      );
    }
    const parsed = tokenResponse.safeParse(json);
    if (!parsed.success) throw new MicrosoftOAuthError("bad_response", "unexpected token response");
    return parsed.data;
  }

  return {
    async exchangeCode({ code, redirectUri, codeVerifier }) {
      const data = await token({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        scope: MICROSOFT_SCOPE_PARAM,
        ...(codeVerifier ? { code_verifier: codeVerifier } : {}),
      });
      const granted = new Set((data.scope ?? "").toLowerCase().split(" ").filter(Boolean));
      if (!hasScope(granted, IMAP_SCOPE) || !hasScope(granted, SMTP_SCOPE)) {
        throw new ProvisionError(
          422,
          "Wok needs access to Outlook mail: allow it on Microsoft's screen",
        );
      }
      if (!data.refresh_token) {
        throw new ProvisionError(
          422,
          "Microsoft sent no refresh token: the request needs offline_access",
        );
      }
      if (!data.id_token) throw new MicrosoftOAuthError("bad_response", "no id_token");
      const claims = idTokenClaims.safeParse(decodeJwtPayload(data.id_token));
      if (!claims.success || claims.data.aud !== client.clientId) {
        throw new MicrosoftOAuthError("bad_response", "id_token is not for this client");
      }
      const rawEmail = claims.data.email ?? claims.data.preferred_username;
      if (!rawEmail || !rawEmail.includes("@")) {
        throw new ProvisionError(422, "Microsoft did not return an email address for this account");
      }
      return {
        value: data.access_token,
        expiresAt: Date.now() + data.expires_in * 1000,
        refreshToken: data.refresh_token,
        email: rawEmail.trim().toLowerCase(),
        ...(claims.data.name ? { name: claims.data.name } : {}),
      };
    },

    async refresh(refreshToken) {
      const data = await token({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        scope: MICROSOFT_SCOPE_PARAM,
      });
      return {
        value: data.access_token,
        expiresAt: Date.now() + data.expires_in * 1000,
        ...(data.refresh_token ? { refreshToken: data.refresh_token } : {}),
      };
    },
  } satisfies MicrosoftOAuth;
}

/**
 * Access tokens for one mailbox: the cached one while it has more than 5 minutes left, else one
 * refresh shared by every caller waiting on it. Keeps any rotated refresh token in memory and
 * reports it to `onRefreshToken` so the service can seal and store it.
 */
export const microsoftTokenSource: (
  oauth: MicrosoftOAuth,
  credentials: MicrosoftCredentials,
  onRefreshToken?: (refreshToken: string) => void,
) => TokenSource = (oauth, credentials, onRefreshToken) => {
  let refreshToken = credentials.refreshToken;
  let cached: MicrosoftAccessToken | null =
    credentials.accessToken && credentials.accessTokenExpiresAt
      ? { value: credentials.accessToken, expiresAt: credentials.accessTokenExpiresAt }
      : null;
  let refreshing: Promise<string> | null = null;
  return {
    get() {
      if (cached && cached.expiresAt - Date.now() > REFRESH_MARGIN_MS) {
        return Promise.resolve(cached.value);
      }
      refreshing ??= oauth
        .refresh(refreshToken)
        .then((next) => {
          cached = next;
          if (next.refreshToken && next.refreshToken !== refreshToken) {
            refreshToken = next.refreshToken;
            onRefreshToken?.(refreshToken);
          }
          return next.value;
        })
        .finally(() => {
          refreshing = null;
        });
      return refreshing;
    },
    invalidate() {
      cached = null;
    },
    isRevoked: (error) => error instanceof MicrosoftGrantRevoked,
  };
};

/**
 * Exchanges the code and saves the account as a personal mailbox, then connects it. An Outlook
 * address needs no domain claim: Microsoft vouched for it, and only its owner could consent.
 */
export async function connectMicrosoft(
  deps: {
    db: Db;
    keyring: Keyring;
    oauth: MicrosoftOAuth;
    /** Where IMAP and SMTP live; Outlook / Office 365 in production. */
    servers?: { imap: ServerEndpoint; smtp: ServerEndpoint };
    connect(mailboxId: string): Promise<void>;
    logger: Logger;
  },
  input: MicrosoftConnectBody,
) {
  const { oauth, logger } = deps;
  let grant: MicrosoftGrant;
  try {
    grant = await oauth.exchangeCode(input);
  } catch (error) {
    if (error instanceof ProvisionError) throw error;
    if (error instanceof MicrosoftGrantRevoked) {
      throw new ProvisionError(400, "Microsoft refused the sign-in code: connect again");
    }
    logger.warn("microsoft.exchange_failed", { error });
    throw new ProvisionError(502, "Microsoft could not be reached: try again");
  }

  const key = grant.email;
  const previous = saving.get(key) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(() => save(deps, input, grant));
  saving.set(key, run);
  try {
    return (await run) satisfies MicrosoftConnectResult;
  } finally {
    if (saving.get(key) === run) saving.delete(key);
  }
}

const saving = new Map<string, Promise<MicrosoftConnectResult>>();

async function save(
  deps: Parameters<typeof connectMicrosoft>[0],
  input: MicrosoftConnectBody,
  grant: MicrosoftGrant,
) {
  const { db, keyring, logger } = deps;
  const address = grant.email;
  input = await placeByAddress(db, input, address);
  const elsewhere = await findMicrosoftMailboxes(db, address);
  if (elsewhere.some((row) => row.orgId !== input.orgId)) {
    throw new ProvisionError(409, `${address} is connected in another workspace`);
  }
  const existing = await findOrgMailbox(db, input.orgId, address);
  if (existing && existing.provider !== "microsoft") {
    throw new ProvisionError(409, `${address} is already a mailbox in this workspace`);
  }
  if (existing) {
    const owners = await mailboxOwnerIds(db, existing.id);
    if (!owners.includes(input.memberId)) {
      throw new ProvisionError(409, `${address} is connected by someone else in this workspace`);
    }
  }
  if (!existing && input.planCaps) {
    const plan = await workspacePlan(db, input.orgId);
    const max = PLAN_LIMITS[plan].mailboxes;
    if (max !== null && (await capUsage(db, input.orgId, "mailboxes")) >= max) {
      throw new ProvisionError(
        409,
        `this workspace's plan holds ${max} inboxes; move to a bigger plan for more`,
      );
    }
  }
  const mailboxId = existing?.id ?? randomUUIDv7();
  const credentials: MicrosoftCredentials = {
    oauth: "microsoft",
    user: address,
    refreshToken: grant.refreshToken,
    accessToken: grant.value,
    accessTokenExpiresAt: grant.expiresAt,
    ...(deps.servers ?? MICROSOFT_SERVERS),
  };
  await saveMailbox(db, {
    id: mailboxId,
    orgId: input.orgId,
    address,
    kind: "personal",
    provider: "microsoft",
    credentialsEnc: await sealCredentials(keyring, mailboxId, credentials),
    ownerMemberId: input.memberId,
    ...(grant.name ? { senderName: grant.name } : {}),
  });
  logger.info("microsoft.connected", { orgId: input.orgId, mailboxId, reconnect: !!existing });
  void deps
    .connect(mailboxId)
    .catch((error: unknown) => logger.error("mailbox.connect_failed", { mailboxId, error }));
  const result: MicrosoftConnectResult = {
    mailboxId,
    address,
    created: !existing,
    orgId: input.orgId,
  };
  return result;
}

const PLACEMENT_REFUSALS = {
  not_a_member: "belongs to a workspace you are not a member of",
  outside_scope: "belongs elsewhere: sign in another way to connect it",
} as const;

const placeByAddress: (
  db: Db,
  input: MicrosoftConnectBody,
  address: string,
) => Promise<MicrosoftConnectBody> = async (db, input, address) => {
  if (!input.userId) return input;
  const place = await placeForAddress(db, {
    userId: input.userId,
    address,
    orgId: input.orgId,
    scopeOrgId: input.scopeOrgId,
  });
  if (!place.ok) throw new ProvisionError(409, `${address} ${PLACEMENT_REFUSALS[place.reason]}`);
  return { ...input, orgId: place.orgId, memberId: place.memberId };
};

/** The scopes as Microsoft's authorization URL wants them. */
export const MICROSOFT_SCOPE_PARAM = MICROSOFT_MAIL_SCOPES.join(" ");

function decodeJwtPayload(jwt: string) {
  const payload = jwt.split(".")[1];
  if (!payload) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}
