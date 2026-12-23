import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { ALL_WORKSPACES, oauthWorkspaceReference, type Db } from "@omni/db";
import { APIError } from "better-auth/api";
import { jwt } from "better-auth/plugins/jwt";

/** Read mail: `inbox`, `search`, `fetch`, `query`. */
export const MAIL_READ_SCOPE = "mail:read";
/** Change per-person and conversation state: `triage`. */
export const MAIL_TRIAGE_SCOPE = "mail:triage";
/** Write drafts for the person to send: `draft_reply`. */
export const MAIL_DRAFT_SCOPE = "mail:draft";

/** Read Drive: `drive_search`, `drive_list`, `drive_fetch`. */
export const DRIVE_READ_SCOPE = "drive:read";
/** Write and edit docs in Drive, never delete: `drive_create_doc`, `drive_edit_doc`. */
export const DRIVE_WRITE_SCOPE = "drive:write";

/** Read recorded meetings: `meetings_search`, `meetings_fetch`, `meetings_group`. */
export const MEETINGS_READ_SCOPE = "meetings:read";
/**
 * Decide a meeting's actions (a task, or a follow-up as a draft: never sent), rename its speakers
 * and share it: `meetings_decide`, `meetings_rename_speaker`, `meetings_share`.
 */
export const MEETINGS_WRITE_SCOPE = "meetings:write";

/** Read the calendar: `calendar_events`, `calendar_find_times`. Never sends or books. */
export const CALENDAR_READ_SCOPE = "calendar:read";

/** Add, move and delete the person's own events with no guests: `calendar_create_event`, `calendar_update_event`, `calendar_delete_event`. Never sends. */
export const CALENDAR_WRITE_SCOPE = "calendar:write";

/**
 * Sync Storage with the desktop app's Finder folder. Only the first-party Wok
 * Desktop client holds it: it is not among the scopes a registered agent may ask for.
 */
export const STORAGE_SYNC_SCOPE = "storage:sync";

/** The first-party desktop app's public client: PKCE, no secret, no consent screen. */
export const DESKTOP_CLIENT_ID = "omni-desktop";
/** Where the desktop app receives its authorization code: its own `omni://` scheme. */
export const DESKTOP_REDIRECT_URI = "omni://oauth/callback";

/** The sync API, and the resource every desktop sync token is bound to. */
export function storageSyncResource(baseURL: string) {
  return new URL("/api/storage/sync", baseURL).toString();
}

export const MCP_SCOPES = [
  MAIL_READ_SCOPE,
  MAIL_TRIAGE_SCOPE,
  MAIL_DRAFT_SCOPE,
  DRIVE_READ_SCOPE,
  DRIVE_WRITE_SCOPE,
  MEETINGS_READ_SCOPE,
  MEETINGS_WRITE_SCOPE,
  CALENDAR_READ_SCOPE,
  CALENDAR_WRITE_SCOPE,
] as const;

/** The scopes an agent's client registers with, and may always ask for. */
export const AGENT_CLIENT_SCOPES = [
  "openid",
  "profile",
  "email",
  "offline_access",
  ...MCP_SCOPES,
] as const;

/** The access-token claim naming the one workspace a grant reaches; absent for every workspace. */
export const WORKSPACE_CLAIM = "omni_workspace";

/** Hosts whose client metadata documents we fetch, unless `MCP_CIMD_HOSTS` says otherwise. */
export const DEFAULT_CIMD_HOSTS = ["claude.ai", "chatgpt.com"];

/**
 * Paths that use the OAuth provider: its endpoints and keys, discovery, the consent screen's
 * workspace pick, and `/mcp`, which checks tokens against its keys.
 */
export function usesOAuthProvider(pathname: string) {
  return (
    pathname === "/mcp" ||
    pathname === "/api/auth/jwks" ||
    pathname.startsWith("/api/auth/oauth2/") ||
    pathname.startsWith("/api/auth/.well-known/") ||
    pathname.startsWith("/.well-known/") ||
    pathname.startsWith("/api/oauth/")
  );
}

/** The MCP endpoint, which is also the resource every access token is bound to. */
export function mcpResource(baseURL: string) {
  return new URL("/mcp", baseURL).toString();
}

export interface McpAuthEnv {
  db: Db;
  baseURL: string;
  webAppURL?: string;
  /** Exact hostnames whose CIMD documents may be fetched. */
  cimdHosts?: string[];
}

export function mcpPlugins(env: McpAuthEnv) {
  const cimdHosts = new Set(env.cimdHosts?.length ? env.cimdHosts : DEFAULT_CIMD_HOSTS);
  return [
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      resource: mcpResource(env.baseURL),
      loginPage: new URL("/api/oauth/login", env.baseURL).toString(),
      consentPage: new URL("/oauth/consent", env.webAppURL ?? env.baseURL).toString(),
      scopes: ["openid", "profile", "email", "offline_access", ...MCP_SCOPES, STORAGE_SYNC_SCOPE],
      advertisedMetadata: {
        scopes_supported: ["openid", "profile", "email", "offline_access", ...MCP_SCOPES],
      },
      resources: [
        {
          identifier: storageSyncResource(env.baseURL),
          name: "Wok Desktop sync",
          allowedScopes: [STORAGE_SYNC_SCOPE],
        },
      ],
      grantTypes: ["authorization_code", "refresh_token"],
      refreshTokenReuseInterval: 0,
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultApplicationType: "infer",
      clientRegistrationDefaultScopes: [...AGENT_CLIENT_SCOPES],
      postLogin: {
        page: new URL("/oauth/consent", env.webAppURL ?? env.baseURL).toString(),
        shouldRedirect: () => false,
        consentReferenceId: async ({ user, session, scopes }) => {
          const reference = await oauthWorkspaceReference(env.db, {
            sessionId: session.id,
            userId: user.id,
            ignorePick: scopes.includes(STORAGE_SYNC_SCOPE),
          });
          if (!reference) {
            throw new APIError("FORBIDDEN", {
              code: "WORKSPACE_NOT_AVAILABLE",
              message: "the chosen workspace is no longer yours",
            });
          }
          return reference;
        },
      },
      schema: {
        oauthClient: { modelName: "oauthClients" },
        oauthResource: { modelName: "oauthResources" },
        oauthClientResource: { modelName: "oauthClientResources" },
        oauthRefreshToken: { modelName: "oauthRefreshTokens" },
        oauthAccessToken: { modelName: "oauthAccessTokens" },
        oauthConsent: { modelName: "oauthConsents" },
        oauthClientAssertion: { modelName: "oauthClientAssertions" },
      },
      customAccessTokenClaims: ({ referenceId }) =>
        referenceId && referenceId !== ALL_WORKSPACES ? { [WORKSPACE_CLAIM]: referenceId } : {},
    }),
    cimd({
      metadataProfile: "mcp-2026-07-28",
      isMetadataDocumentUrlAllowed: (clientIdUrl) => cimdHosts.has(new URL(clientIdUrl).hostname),
      fetchClientMetadataResource: (input, init) => fetch(input, { ...init, redirect: "manual" }),
    }),
  ];
}
