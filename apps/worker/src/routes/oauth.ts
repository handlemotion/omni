import { AGENT_CLIENT_SCOPES } from "@omni/auth";
import { chooseOAuthWorkspace, widenAgentClientScopes } from "@omni/db";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import type { AppEnv } from "../context.ts";
import { zValidator } from "../validator.ts";

function isSignatureParam(key: string) {
  return key === "sig" || key === "exp" || key.startsWith("ba_");
}

const workspaceBody = z.object({
  workspace: z.string().min(1).nullable(),
});

/**
 * Before an agent's authorize request reaches Better Auth: a client registered before one of the
 * scopes it now asks for existed gets it, so adding a scope never breaks older connections.
 */
export const widenAgentClient = createMiddleware<AppEnv>(async (c, next) => {
  const query = new URL(c.req.url).searchParams;
  const clientId = query.get("client_id");
  const asked = query.get("scope")?.split(" ").filter(Boolean) ?? [];
  const offered = new Set<string>(AGENT_CLIENT_SCOPES);
  if (clientId && asked.length && asked.every((scope) => offered.has(scope))) {
    await widenAgentClientScopes(c.var.db, clientId, AGENT_CLIENT_SCOPES);
  }
  await next();
});

export const oauth = new Hono<AppEnv>()
  .get("/login", (c) => {
    const authorize = new URLSearchParams();
    for (const [key, value] of new URL(c.req.url).searchParams) {
      if (!isSignatureParam(key)) authorize.append(key, value);
    }
    const next = `/api/auth/oauth2/authorize?${authorize.toString()}`;
    const login = new URL("/login", c.var.config.auth.webAppURL);
    login.searchParams.set("redirect", next);
    return c.redirect(login.toString(), 302);
  })
  .post("/workspace", zValidator("json", workspaceBody), async (c) => {
    const session = await c.var.auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) throw new HTTPException(401, { message: "sign in first" });
    const chosen = await chooseOAuthWorkspace(c.var.db, {
      sessionId: session.session.id,
      userId: session.user.id,
      orgId: c.req.valid("json").workspace,
    });
    if (!chosen) throw new HTTPException(403, { message: "not one of your workspaces" });
    return c.json({ ok: true });
  });
