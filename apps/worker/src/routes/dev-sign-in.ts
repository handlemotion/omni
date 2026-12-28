import { createAuth, withSignInRequest } from "@omni/auth";
import {
  addLocation,
  createOrgWithOwner,
  createThread,
  ensurePersonalSpace,
  findMailboxByAddress,
  forMember,
  saveMailbox,
  schema,
  setMailboxStatus,
  upsertFolder,
  upsertMessage,
} from "@omni/db";
import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../context.ts";
import { apiError } from "../errors.ts";
import { modules } from "../modules.ts";

const DEV_EMAIL = "dev@example.com";
const DEV_NAME = "Dev";
const DEV_ORG_NAME = "Wok Dev";
const DEV_ORG_SLUG = "omni-dev";
const DEFAULT_REDIRECT = `/${DEV_ORG_SLUG}/mail/inbox`;

function safeRedirect(raw: string | undefined) {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return DEFAULT_REDIRECT;
  }
  return raw;
}

const REPORT_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#111}
a{color:#2563eb;text-decoration:none}
</style></head><body>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;border-collapse:collapse">
  <tr><td style="padding:16px 0 12px"><span style="font-size:16px;color:#111">acme</span> <span style="color:#aaa">/</span> <span style="font-size:16px;font-weight:600">app</span></td></tr>
  <tr><td style="padding:8px 0 16px">
    <h1 style="margin:0;font-size:24px;font-weight:600">Weekly report</h1>
    <p style="margin:4px 0 12px;font-size:14px;color:#333">21 December 2026 &ndash; 28 December 2026</p>
    <p style="margin:0;font-size:14px;color:#555">Here&rsquo;s a look at the performance and activity on your <a href="https://example.com/db">app database</a>.</p>
  </td></tr>
  <tr><td style="padding:0 0 10px">
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:6px;border-collapse:separate">
      <tr>
        <td style="padding:16px;font-size:14px;font-weight:600">Drop unused index crm_deal_people_person_id_idx <span style="color:#888;font-weight:400">#11</span></td>
        <td style="padding:16px;text-align:right;white-space:nowrap;font-size:13px"><a href="https://example.com/11">View</a></td>
      </tr>
    </table>
  </td></tr>
  <tr><td style="padding:0 0 12px">
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;border-radius:6px">
      <tr><td style="padding:14px 16px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px">select bytes from storage_usage where storage_usage.org_id = $1 for update</td></tr>
      <tr><td style="padding:0 16px 12px;font-size:12px;color:#555">Count: <strong>276</strong> &middot; p99: <strong style="color:#b91c1c">1,455 ms</strong> &middot; Cache hit: <strong>100.0%</strong></td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;

const RECEIPT_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;background:#fff}
</style></head><body>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%">
    <tr><td style="background:#000;color:#fff;padding:32px 24px">
      <div style="font-size:14px">Rides</div>
      <div style="font-size:28px;font-weight:700;padding-top:16px">Thanks for riding, Dev</div>
    </td></tr>
    <tr><td style="padding:24px;color:#111">
      <div style="font-size:22px;font-weight:700">Total &mdash; &euro;8.15</div>
      <p style="font-size:14px;color:#555;margin:12px 0 0">Trip fare: &euro;7.40 &middot; Wait time: &euro;0.75</p>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;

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

async function seedMockInboxIfEmpty(
  db: AppEnv["Variables"]["db"],
  bucket: R2Bucket,
  org: { orgId: string; memberId: string },
) {
  const existing = await forMember(db, org.memberId).listThreads({ view: "inbox", limit: 1 });
  if (existing.length > 0) return;

  let mailboxId = await findMailboxByAddress(db, org.orgId, DEV_EMAIL);
  if (!mailboxId) {
    mailboxId = crypto.randomUUID();
    await saveMailbox(db, {
      id: mailboxId,
      orgId: org.orgId,
      address: DEV_EMAIL,
      kind: "personal",
      provider: "imap",
      credentialsEnc: "",
      ownerMemberId: org.memberId,
    });
    await setMailboxStatus(db, mailboxId, "disabled");
  }

  const folder = await upsertFolder(db, {
    orgId: org.orgId,
    mailboxId,
    path: "INBOX",
    role: "inbox",
    uidvalidity: 1_700_000_000,
    uidnext: 100,
    highestModseq: null,
  });

  const now = Date.now();
  const samples = [
    {
      uid: 1,
      subject: "[acme/app/main] Weekly database report",
      fromName: "Acme DB",
      fromAddress: "reports@acme.example.com",
      text: "Weekly report: 21 December 2026 - 28 December 2026",
      html: REPORT_HTML,
      sentAt: new Date(now - 5 * 60_000),
    },
    {
      uid: 2,
      subject: "Your Friday morning trip with Rides",
      fromName: "Rides",
      fromAddress: "noreply@rides.example.com",
      text: "Thanks for riding, Dev. Total: €8.15",
      html: RECEIPT_HTML,
      sentAt: new Date(now - 2 * 3_600_000),
    },
    {
      uid: 3,
      subject: "Dinner on Saturday?",
      fromName: "Marco Bellini",
      fromAddress: "marco@example.com",
      text: "Hi Dev,\n\nWe're doing dinner at ours on Saturday around 8. Want to join?\n\nMarco",
      html: null,
      sentAt: new Date(now - 24 * 3_600_000),
    },
  ];

  for (const sample of samples) {
    const threadId = await createThread(db, {
      orgId: org.orgId,
      mailboxId,
      subjectKey: sample.subject.toLowerCase(),
      lastMessageAt: sample.sentAt,
    });
    const htmlR2Key = sample.html
      ? `${org.orgId}/${mailboxId}/html/dev-mock-${sample.uid}.html`
      : null;
    if (htmlR2Key && sample.html) {
      await bucket.put(htmlR2Key, sample.html, {
        httpMetadata: { contentType: "text/html; charset=utf-8" },
      });
    }
    const stored = await upsertMessage(db, {
      orgId: org.orgId,
      mailboxId,
      threadId,
      folderId: folder.id,
      imapUid: sample.uid,
      messageIdHeader: `<dev-mock-${sample.uid}@omni-dev.test>`,
      subject: sample.subject,
      fromAddress: sample.fromAddress,
      fromName: sample.fromName,
      to: [{ name: DEV_NAME, address: DEV_EMAIL }],
      sentAt: sample.sentAt,
      cleanText: sample.text,
      htmlR2Key,
    });
    await addLocation(db, {
      orgId: org.orgId,
      mailboxId,
      folderId: folder.id,
      uid: sample.uid,
      messageId: stored.id,
      flags: sample.uid === 3 ? [] : ["\\Seen"],
      modseq: null,
    });
  }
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
