import { createAuth, withSignInRequest } from "@omni/auth";
import { createOrgWithOwner, ensurePersonalSpace, schema } from "@omni/db";
import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../context.ts";
import { apiError } from "../errors.ts";
import { modules } from "../modules.ts";
import { DEV_EMAIL, DEV_NAME, seedMockInboxIfEmpty } from "./dev-inbox.ts";

const DEV_ORG_NAME = "Wok Dev";
const DEV_ORG_SLUG = "omni-dev";
const DEFAULT_REDIRECT = `/${DEV_ORG_SLUG}/mail/inbox`;

function safeRedirect(raw: string | undefined) {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return DEFAULT_REDIRECT;
  }
  return raw;
}

async function ensureDevOrg(c: AppEnv["Variables"]) {
  const { db } = c;
  const org = await createOrgWithOwner(db, {
    name: DEV_ORG_NAME,
    slug: DEV_ORG_SLUG,
    ownerEmail: DEV_EMAIL,
    ownerName: DEV_NAME,
  });
  const [subscribed] = await db
    .select({ id: schema.subscriptions.id })
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.orgId, org.orgId));
  if (!subscribed) {
    await db.insert(schema.subscriptions).values({
      id: crypto.randomUUID(),
      orgId: org.orgId,
      plan: "omnipresent",
      status: "active",
      periodStart: new Date(),
    });
  } else {
    await db
      .update(schema.subscriptions)
      .set({ periodStart: new Date() })
      .where(
        and(eq(schema.subscriptions.orgId, org.orgId), isNull(schema.subscriptions.periodStart)),
      );
  }
  const [member] = await db
    .select({ userId: schema.members.userId })
    .from(schema.members)
    .where(eq(schema.members.id, org.memberId));
  if (member) await ensurePersonalSpace(db, member.userId);
  return org;
}

/**
 * Dev-only one-click sign-in route (`ENVIRONMENT=development` only; returns 404 elsewhere).
 * Ensures the `dev@example.com` workspace and mock inbox exist, issues a real Better Auth session
 * cookie via the email-OTP flow in memory, and redirects into the app already signed in.
 */
export const devSignIn = new Hono<AppEnv>().get("/sign-in", async (c) => {
  if (c.var.config.ENVIRONMENT !== "development") {
    return apiError(c, "not_found", "not found");
  }
  const org = await ensureDevOrg(c.var);
  await seedMockInboxIfEmpty(c.var.db, c.env.MAIL_BUCKET, org);

  const origin = new URL(c.var.config.auth.baseURL).origin;
  let otp: string | undefined;
  const auth = createAuth({
    db: c.var.db,
    ...c.var.config.auth,
    modules,
    oauthProvider: false,
    sendEmailOtp: async (input) => {
      otp = input.otp;
    },
    sendInvitation: async () => {},
  });

  const sent = await withSignInRequest(() =>
    auth.handler(
      new Request(new URL("/api/auth/email-otp/send-verification-otp", origin), {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify({ email: DEV_EMAIL, type: "sign-in" }),
      }),
    ),
  );
  if (!sent.ok || !otp) {
    return apiError(c, "internal_server_error", "could not issue dev sign-in code");
  }

  const verified = await withSignInRequest(() =>
    auth.handler(
      new Request(new URL("/api/auth/sign-in/email-otp", origin), {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify({ email: DEV_EMAIL, otp }),
      }),
    ),
  );
  if (!verified.ok) {
    return apiError(c, "internal_server_error", "could not verify dev sign-in code");
  }

  const headers = new Headers({ location: safeRedirect(c.req.query("redirect")) });
  for (const cookie of verified.headers.getSetCookie()) {
    headers.append("set-cookie", cookie);
  }
  return new Response(null, { status: 302, headers });
});
